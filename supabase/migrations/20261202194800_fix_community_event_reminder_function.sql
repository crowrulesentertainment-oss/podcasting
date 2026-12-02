-- Fix reminder processing for the existing composite-key RSVP table.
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
  return new;
end;
$function$;
revoke all on function private.reset_community_event_rsvp_reminder() from public,anon,authenticated;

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
    select r.event_id,r.user_id,e.title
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
      where event_id=v_rsvp.event_id and user_id=v_rsvp.user_id and reminder_sent_at is null;
    v_sent := v_sent+1;
  end loop;
  return v_sent;
end;
$function$;
revoke all on function private.send_community_event_reminders() from public,anon,authenticated;
