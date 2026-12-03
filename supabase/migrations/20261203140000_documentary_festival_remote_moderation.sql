-- Phase 5.56: durable director moderation for remote production rooms.
create table if not exists public.podcast_documentary_festival_remote_bans (
  id uuid primary key default gen_random_uuid(),
  festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
  schedule_id uuid not null references public.podcast_documentary_festival_schedule(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null default '',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(schedule_id,user_id)
);
create index if not exists documentary_remote_bans_user_idx
  on public.podcast_documentary_festival_remote_bans(schedule_id,user_id);
alter table public.podcast_documentary_festival_remote_bans enable row level security;
revoke all on public.podcast_documentary_festival_remote_bans from anon;
grant select,insert,delete on public.podcast_documentary_festival_remote_bans to authenticated;
drop policy if exists documentary_remote_bans_read on public.podcast_documentary_festival_remote_bans;
create policy documentary_remote_bans_read
on public.podcast_documentary_festival_remote_bans for select to authenticated
using (
  user_id=(select auth.uid())
  or exists (
    select 1 from public.podcast_documentary_festivals f
    where f.id=podcast_documentary_festival_remote_bans.festival_id and f.created_by=(select auth.uid())
  )
  or exists (
    select 1 from public.podcast_documentary_festival_staff st
    where st.festival_id=podcast_documentary_festival_remote_bans.festival_id
      and st.user_id=(select auth.uid()) and st.role in ('director','producer','stage_manager')
  )
);
drop policy if exists documentary_remote_bans_insert on public.podcast_documentary_festival_remote_bans;
create policy documentary_remote_bans_insert
on public.podcast_documentary_festival_remote_bans for insert to authenticated
with check (
  created_by=(select auth.uid())
  and user_id<>(select auth.uid())
  and exists (
    select 1 from public.podcast_documentary_festival_schedule s
    join public.podcast_documentary_festivals f on f.id=s.festival_id
    where s.id=podcast_documentary_festival_remote_bans.schedule_id
      and s.festival_id=podcast_documentary_festival_remote_bans.festival_id
      and (f.created_by=(select auth.uid()) or exists (
        select 1 from public.podcast_documentary_festival_staff st
        where st.festival_id=f.id and st.user_id=(select auth.uid())
          and st.role in ('director','producer','stage_manager')
      ))
  )
);
drop policy if exists documentary_remote_bans_delete on public.podcast_documentary_festival_remote_bans;
create policy documentary_remote_bans_delete
on public.podcast_documentary_festival_remote_bans for delete to authenticated
using (
  exists (
    select 1 from public.podcast_documentary_festivals f
    where f.id=podcast_documentary_festival_remote_bans.festival_id and f.created_by=(select auth.uid())
  )
  or exists (
    select 1 from public.podcast_documentary_festival_staff st
    where st.festival_id=podcast_documentary_festival_remote_bans.festival_id
      and st.user_id=(select auth.uid()) and st.role in ('director','producer','stage_manager')
  )
);
