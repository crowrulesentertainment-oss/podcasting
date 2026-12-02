-- Phase 5.23: opt-in event reminders, delivered in-app within 24 hours of an event.
alter table public.community_event_rsvps
  add column if not exists reminders_enabled boolean not null default true,
  add column if not exists reminder_sent_at timestamptz;

create index if not exists community_event_rsvps_reminder_due_idx
  on public.community_event_rsvps(reminder_sent_at)
  where reminders_enabled=true and reminder_sent_at is null and response in ('going','interested');

create or replace function private.reset_community_event_rsvp_reminder()
returns trigger
language plpgsql
set search_path=''
as $function$
begin
  if new.response is distinct from old.response
     or new.reminders_enabled is distinct from old.reminders_enabled then
    new.reminder_sent_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.reset_community_event_rsvp_reminder() from public,anon,authenticated;
drop trigger if exists community_event_rsvp_reset_reminder on public.community_event_rsvps;
create trigger community_event_rsvp_reset_reminder
before update on public.community_event_rsvps
for each row execute function private.reset_community_event_rsvp_reminder();

create or replace function private.send_community_event_reminders()
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_rsvp record;
  v_sent integer := 0;
begin
  for v_rsvp in
    select r.id,r.event_id,r.user_id,e.title
    from public.community_event_rsvps r
    join public.community_events e on e.id=r.event_id
    where r.response in ('going','interested')
      and r.reminders_enabled=true
      and r.reminder_sent_at is null
      and e.status='published'
      and e.is_published=true
      and e.starts_at>now()
      and e.starts_at<=now()+interval '24 hours'
    order by e.starts_at
    for update of r skip locked
  loop
    insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
    values(v_rsvp.user_id,null,'event_reminder',
      'Reminder: '||v_rsvp.title||' is coming up within 24 hours.',
      '/podcasting/community.html#event-'||v_rsvp.event_id);
    update public.community_event_rsvps
      set reminder_sent_at=now()
      where id=v_rsvp.id and reminder_sent_at is null;
    v_sent := v_sent+1;
  end loop;
  return v_sent;
end;
$function$;
revoke all on function private.send_community_event_reminders() from public,anon,authenticated;

select cron.schedule(
  'community-event-reminders',
  '0 * * * *',
  'select private.send_community_event_reminders();'
);
