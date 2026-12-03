-- Phase 5.55: private remote production rooms and Realtime authorization.
create table if not exists public.podcast_documentary_festival_remote_sessions (
  id uuid primary key default gen_random_uuid(),
  festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
  schedule_id uuid not null unique references public.podcast_documentary_festival_schedule(id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting','live','closed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists documentary_remote_sessions_festival_idx
  on public.podcast_documentary_festival_remote_sessions(festival_id,status);
alter table public.podcast_documentary_festival_remote_sessions enable row level security;
revoke all on public.podcast_documentary_festival_remote_sessions from anon;
grant select,insert,update on public.podcast_documentary_festival_remote_sessions to authenticated;
drop policy if exists documentary_remote_sessions_staff_read on public.podcast_documentary_festival_remote_sessions;
create policy documentary_remote_sessions_staff_read
on public.podcast_documentary_festival_remote_sessions for select to authenticated
using (
  exists (select 1 from public.podcast_documentary_festivals f
    where f.id=podcast_documentary_festival_remote_sessions.festival_id and f.created_by=(select auth.uid()))
  or exists (select 1 from public.podcast_documentary_festival_staff st
    where st.festival_id=podcast_documentary_festival_remote_sessions.festival_id and st.user_id=(select auth.uid()))
);
drop policy if exists documentary_remote_sessions_producer_insert on public.podcast_documentary_festival_remote_sessions;
create policy documentary_remote_sessions_producer_insert
on public.podcast_documentary_festival_remote_sessions for insert to authenticated
with check (
  created_by=(select auth.uid())
  and exists (select 1 from public.podcast_documentary_festival_schedule s
    join public.podcast_documentary_festivals f on f.id=s.festival_id
    where s.id=podcast_documentary_festival_remote_sessions.schedule_id and s.festival_id=podcast_documentary_festival_remote_sessions.festival_id
      and (f.created_by=(select auth.uid()) or exists (
        select 1 from public.podcast_documentary_festival_staff st
        where st.festival_id=f.id and st.user_id=(select auth.uid())
          and st.role in ('director','producer')
      )))
);
drop policy if exists documentary_remote_sessions_producer_update on public.podcast_documentary_festival_remote_sessions;
create policy documentary_remote_sessions_producer_update
on public.podcast_documentary_festival_remote_sessions for update to authenticated
using (
  exists (select 1 from public.podcast_documentary_festivals f
    where f.id=festival_id and f.created_by=(select auth.uid()))
  or exists (select 1 from public.podcast_documentary_festival_staff st
    where st.festival_id=podcast_documentary_festival_remote_sessions.festival_id and st.user_id=(select auth.uid())
      and st.role in ('director','producer'))
)
with check (
  exists (select 1 from public.podcast_documentary_festivals f
    where f.id=festival_id and f.created_by=(select auth.uid()))
  or exists (select 1 from public.podcast_documentary_festival_staff st
    where st.festival_id=festival_id and st.user_id=(select auth.uid())
      and st.role in ('director','producer'))
);
-- Private Realtime topic: festival-remote:<schedule UUID>. SDP/ICE and presence
-- are only available to assigned staff and the festival owner.
drop policy if exists documentary_remote_room_receive on realtime.messages;
create policy documentary_remote_room_receive
on realtime.messages for select to authenticated
using (
  extension in ('broadcast','presence')
  and (select realtime.topic()) ~ '^festival-remote:[0-9a-fA-F-]{36}$'
  and exists (
    select 1 from public.podcast_documentary_festival_schedule s
    join public.podcast_documentary_festivals f on f.id=s.festival_id
    where s.id=substring((select realtime.topic()) from 17)::uuid
      and (f.created_by=(select auth.uid()) or exists (
        select 1 from public.podcast_documentary_festival_staff st
        where st.festival_id=f.id and st.user_id=(select auth.uid())
      ))
  )
);
drop policy if exists documentary_remote_room_publish on realtime.messages;
create policy documentary_remote_room_publish
on realtime.messages for insert to authenticated
with check (
  extension in ('broadcast','presence')
  and (select realtime.topic()) ~ '^festival-remote:[0-9a-fA-F-]{36}$'
  and exists (
    select 1 from public.podcast_documentary_festival_schedule s
    join public.podcast_documentary_festivals f on f.id=s.festival_id
    where s.id=substring((select realtime.topic()) from 17)::uuid
      and (f.created_by=(select auth.uid()) or exists (
        select 1 from public.podcast_documentary_festival_staff st
        where st.festival_id=f.id and st.user_id=(select auth.uid())
      ))
  )
);
