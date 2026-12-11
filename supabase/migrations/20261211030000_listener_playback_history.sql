create table if not exists public.podcast_listener_playback_history (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 podcast_id uuid not null references public.podcasts(id) on delete cascade,
 episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
 position_seconds integer not null default 0 check(position_seconds>=0),
 duration_seconds integer null check(duration_seconds is null or duration_seconds>0),
 completed boolean not null default false,
 last_played_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint podcast_listener_playback_history_user_episode_key unique(user_id,episode_id)
);
create index if not exists podcast_listener_playback_history_user_recent_idx
 on public.podcast_listener_playback_history(user_id,last_played_at desc);
alter table public.podcast_listener_playback_history enable row level security;
drop policy if exists "Listeners read own playback history" on public.podcast_listener_playback_history;
create policy "Listeners read own playback history" on public.podcast_listener_playback_history
 for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Listeners insert own playback history" on public.podcast_listener_playback_history;
create policy "Listeners insert own playback history" on public.podcast_listener_playback_history
 for insert to authenticated with check ((select auth.uid())=user_id);
drop policy if exists "Listeners update own playback history" on public.podcast_listener_playback_history;
create policy "Listeners update own playback history" on public.podcast_listener_playback_history
 for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
drop policy if exists "Listeners delete own playback history" on public.podcast_listener_playback_history;
create policy "Listeners delete own playback history" on public.podcast_listener_playback_history
 for delete to authenticated using ((select auth.uid())=user_id);
revoke all on public.podcast_listener_playback_history from anon,public;
grant select,insert,update,delete on public.podcast_listener_playback_history to authenticated;