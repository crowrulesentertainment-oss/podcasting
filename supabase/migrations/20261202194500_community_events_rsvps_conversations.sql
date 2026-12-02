-- Phase 5.23: extend the existing community event and RSVP system; do not duplicate it.
-- RSVP attendance is private unless the member explicitly opts in.
alter table public.community_event_rsvps
  add column if not exists show_attendance boolean not null default false;
create index if not exists community_event_rsvps_event_response_idx
  on public.community_event_rsvps(event_id,response);

drop policy if exists "Read event RSVPs" on public.community_event_rsvps;
create policy "Read own hosted or opted-in public RSVPs"
on public.community_event_rsvps for select to anon,authenticated
using (
  (select auth.uid()) is not null and user_id=(select auth.uid())
  or exists(select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.host_id=(select auth.uid()))
  or (show_attendance=true and exists(select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.status='published'
      and e.is_published=true and e.visibility='public'))
);

create table if not exists public.community_event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.community_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists community_event_comments_event_idx
  on public.community_event_comments(event_id,created_at asc);
create index if not exists community_event_comments_user_idx
  on public.community_event_comments(user_id,created_at desc);

alter table public.community_event_comments enable row level security;
revoke all on table public.community_event_comments from anon,authenticated;
grant select on table public.community_event_comments to anon,authenticated;
grant insert,update,delete on table public.community_event_comments to authenticated;
create policy "Read comments on public published events"
on public.community_event_comments for select to anon,authenticated
using (exists(select 1 from public.community_events e
  where e.id=community_event_comments.event_id and e.status='published' and e.is_published=true and e.visibility='public'));
create policy "Authenticated members read comments on member events"
on public.community_event_comments for select to authenticated
using (exists(select 1 from public.community_events e
  where e.id=community_event_comments.event_id and e.status='published' and e.is_published=true and e.visibility='members'));
create policy "Members comment on published events"
on public.community_event_comments for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.community_events e
    where e.id=community_event_comments.event_id and e.status='published' and e.is_published=true)
);
create policy "Members edit their own event comments"
on public.community_event_comments for update to authenticated
using (user_id=(select auth.uid()))
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.community_events e
    where e.id=community_event_comments.event_id and e.status='published' and e.is_published=true)
);
create policy "Members delete their own event comments"
on public.community_event_comments for delete to authenticated
using (user_id=(select auth.uid()));

create or replace function private.notify_community_event_activity()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_event public.community_events%rowtype;
  v_event_id uuid;
  v_actor uuid;
  v_host uuid;
  v_recipient uuid;
begin
  if tg_table_name in ('community_event_rsvps','community_event_comments') then
    v_event_id := nullif(to_jsonb(new)->>'event_id','')::uuid;
    v_actor := nullif(to_jsonb(new)->>'user_id','')::uuid;
    select * into v_event from public.community_events where id=v_event_id;
    v_host := v_event.host_id;
    if v_host is not null and v_host<>v_actor then
      insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
      values(v_host,v_actor,
        case when tg_table_name='community_event_rsvps' then 'event_rsvp' else 'event_comment' end,
        case when tg_table_name='community_event_rsvps' then 'A member responded to your event: ' else 'A member commented on your event: ' end||v_event.title,
        '/podcasting/community.html#event-'||v_event.id);
    end if;
    return new;
  elsif tg_table_name='community_events' then
    v_event_id := nullif(to_jsonb(new)->>'id','')::uuid;
    v_host := nullif(to_jsonb(new)->>'host_id','')::uuid;
    if to_jsonb(new)->>'status'='cancelled'
      and to_jsonb(old)->>'status' is distinct from 'cancelled' then
      select * into v_event from public.community_events where id=v_event_id;
      for v_recipient in
        select user_id from public.community_event_rsvps
        where event_id=v_event_id and response in ('going','interested') and user_id<>v_host
      loop
        insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
        values(v_recipient,v_host,'event_cancelled',
          'An event you responded to was cancelled: '||v_event.title,
          '/podcasting/community.html#event-'||v_event.id);
      end loop;
    end if;
    return new;
  end if;
  return coalesce(new,old);
end;
$function$;

revoke all on function private.notify_community_event_activity() from public,anon,authenticated;
drop trigger if exists community_event_rsvp_notification on public.community_event_rsvps;
create trigger community_event_rsvp_notification after insert on public.community_event_rsvps
for each row execute function private.notify_community_event_activity();
drop trigger if exists community_event_comment_notification on public.community_event_comments;
create trigger community_event_comment_notification after insert on public.community_event_comments
for each row execute function private.notify_community_event_activity();
drop trigger if exists community_event_cancel_notification on public.community_events;
create trigger community_event_cancel_notification after update of status on public.community_events
for each row execute function private.notify_community_event_activity();

revoke all on table public.community_event_comments from anon;
revoke truncate,references,trigger on table public.community_event_comments from authenticated;
