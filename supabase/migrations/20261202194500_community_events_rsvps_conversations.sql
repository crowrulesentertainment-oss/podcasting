-- Phase 5.23: member-created community events, private RSVP controls, and event conversations.
create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 5 and 140),
  description text not null check (char_length(btrim(description)) between 10 and 3000),
  event_type text not null default 'community_meetup'
    check (event_type in ('community_meetup','listening_party','live_discussion','creator_qa','watch_party','other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  timezone text not null default 'America/Los_Angeles',
  location_text text,
  meeting_url text check (meeting_url is null or meeting_url ~ '^https://'),
  status text not null default 'published'
    check (status in ('published','cancelled','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index if not exists community_events_public_start_idx
  on public.community_events(status,starts_at) where status='published';
create index if not exists community_events_owner_idx
  on public.community_events(created_by,starts_at desc);

create table if not exists public.community_event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.community_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  response text not null default 'going' check (response in ('going','interested')),
  show_attendance boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,user_id)
);
create index if not exists community_event_rsvps_user_idx
  on public.community_event_rsvps(user_id,updated_at desc);
create index if not exists community_event_rsvps_event_idx
  on public.community_event_rsvps(event_id,response);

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

alter table public.community_events enable row level security;
alter table public.community_event_rsvps enable row level security;
alter table public.community_event_comments enable row level security;

revoke all on table public.community_events,public.community_event_rsvps,public.community_event_comments from anon,authenticated;
grant select on table public.community_events to anon,authenticated;
grant insert,update,delete on table public.community_events to authenticated;
grant select,insert,update,delete on table public.community_event_rsvps to authenticated;
grant select,insert,update,delete on table public.community_event_comments to authenticated;

create policy "Public can read published community events"
on public.community_events for select to anon,authenticated
using (status='published' or created_by=(select auth.uid()));
create policy "Members create community events"
on public.community_events for insert to authenticated
with check (created_by=(select auth.uid()) and status='published');
create policy "Owners update their community events"
on public.community_events for update to authenticated
using (created_by=(select auth.uid()))
with check (created_by=(select auth.uid()));
create policy "Owners delete their community events"
on public.community_events for delete to authenticated
using (created_by=(select auth.uid()));

create policy "Members read own or opted-in public RSVPs"
on public.community_event_rsvps for select to authenticated
using (
  user_id=(select auth.uid())
  or (show_attendance=true and exists(
    select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.status='published'
  ))
);
create policy "Members RSVP to future published events"
on public.community_event_rsvps for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.status='published' and e.starts_at>now())
);
create policy "Members update their own RSVP"
on public.community_event_rsvps for update to authenticated
using (user_id=(select auth.uid()))
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.community_events e
    where e.id=community_event_rsvps.event_id and e.status='published' and e.starts_at>now())
);
create policy "Members remove their own RSVP"
on public.community_event_rsvps for delete to authenticated
using (user_id=(select auth.uid()));

create policy "Public can read comments on published community events"
on public.community_event_comments for select to anon,authenticated
using (exists(select 1 from public.community_events e where e.id=community_event_comments.event_id and e.status='published'));
create policy "Members comment on published community events"
on public.community_event_comments for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.community_events e where e.id=community_event_comments.event_id and e.status='published')
);
create policy "Members edit their own event comments"
on public.community_event_comments for update to authenticated
using (user_id=(select auth.uid()))
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.community_events e where e.id=community_event_comments.event_id and e.status='published')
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
  v_recipient uuid;
begin
  if tg_table_name='community_event_rsvps' then
    select * into v_event from public.community_events where id=new.event_id;
    if v_event.created_by is not null and v_event.created_by<>new.user_id then
      insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
      values(v_event.created_by,new.user_id,'event_rsvp',
        'A member responded to your event: '||v_event.title,
        '/podcasting/community.html#event-'||v_event.id);
    end if;
    return new;
  elsif tg_table_name='community_event_comments' then
    select * into v_event from public.community_events where id=new.event_id;
    if v_event.created_by is not null and v_event.created_by<>new.user_id then
      insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
      values(v_event.created_by,new.user_id,'event_comment',
        'A member commented on your event: '||v_event.title,
        '/podcasting/community.html#event-'||v_event.id);
    end if;
    return new;
  elsif tg_table_name='community_events' then
    if new.status='cancelled' and old.status is distinct from 'cancelled' then
      for v_recipient in
        select user_id from public.community_event_rsvps
        where event_id=new.id and user_id<>new.created_by
      loop
        insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
        values(v_recipient,new.created_by,'event_cancelled',
          'An event you responded to was cancelled: '||new.title,
          '/podcasting/community.html#event-'||new.id);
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

revoke all on table public.community_events,public.community_event_rsvps,public.community_event_comments from anon;
revoke truncate,references,trigger on table public.community_events,public.community_event_rsvps,public.community_event_comments from authenticated;
