create table if not exists public.podcast_documentary_festival_rehearsals (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 run_type text not null default 'full_rehearsal' check (run_type in ('full_rehearsal','connectivity_failover','obs_failover','recording_recovery','archive_restore')),
 status text not null default 'planned' check (status in ('planned','in_progress','passed','failed','blocked')),
 checks jsonb not null default '[]'::jsonb check (jsonb_typeof(checks)='array'),
 summary text,
 started_by uuid not null references auth.users(id),
 completed_by uuid references auth.users(id),
 started_at timestamptz,
 completed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint documentary_festival_rehearsal_summary_length check (summary is null or char_length(summary)<=4000)
);
create index if not exists documentary_festival_rehearsals_festival_created_idx on public.podcast_documentary_festival_rehearsals(festival_id,created_at desc);
alter table public.podcast_documentary_festival_rehearsals enable row level security;
revoke all on public.podcast_documentary_festival_rehearsals from anon;
grant select,insert,update on public.podcast_documentary_festival_rehearsals to authenticated;
drop policy if exists "Festival production leads view rehearsals" on public.podcast_documentary_festival_rehearsals;
create policy "Festival production leads view rehearsals" on public.podcast_documentary_festival_rehearsals for select to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_rehearsals.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
);
drop policy if exists "Festival production leads create rehearsals" on public.podcast_documentary_festival_rehearsals;
create policy "Festival production leads create rehearsals" on public.podcast_documentary_festival_rehearsals for insert to authenticated with check (
 started_by=(select auth.uid()) and (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_rehearsals.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
 )
);
drop policy if exists "Festival production leads update rehearsals" on public.podcast_documentary_festival_rehearsals;
create policy "Festival production leads update rehearsals" on public.podcast_documentary_festival_rehearsals for update to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_rehearsals.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
) with check (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_rehearsals.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
);
