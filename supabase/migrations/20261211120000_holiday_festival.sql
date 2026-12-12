-- CrowRules Holiday Festival: creator nominations and privacy-preserving listener voting.
create table if not exists public.holiday_festival_entries (
  id uuid primary key default gen_random_uuid(),
  festival_year integer not null default 2027 check (festival_year between 2027 and 2035),
  season text not null default 'all-year' check (season in ('winter','spring','summer','autumn','all-year')),
  award_category text not null check (award_category in ('creator_of_the_year','episode_of_the_year','rising_creator','community_voice','seasonal_story')),
  nominee_name text not null check (char_length(btrim(nominee_name)) between 2 and 100),
  show_title text not null check (char_length(btrim(show_title)) between 2 and 140),
  episode_title text not null check (char_length(btrim(episode_title)) between 2 and 180),
  episode_url text check (episode_url is null or episode_url ~ '^https://'),
  story text not null check (char_length(btrim(story)) between 20 and 1200),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint holiday_festival_entry_unique unique (festival_year, award_category, submitted_by, episode_title)
);
create table if not exists public.holiday_festival_votes (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.holiday_festival_entries(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint holiday_festival_one_vote unique (entry_id, voter_id)
);
alter table public.holiday_festival_entries enable row level security;
alter table public.holiday_festival_votes enable row level security;
drop policy if exists "Festival entries are public" on public.holiday_festival_entries;
create policy "Festival entries are public" on public.holiday_festival_entries for select to anon, authenticated using (true);
drop policy if exists "Members submit their own festival entries" on public.holiday_festival_entries;
create policy "Members submit their own festival entries" on public.holiday_festival_entries for insert to authenticated with check ((select auth.uid()) = submitted_by);
drop policy if exists "Members update their own festival entries" on public.holiday_festival_entries;
create policy "Members update their own festival entries" on public.holiday_festival_entries for update to authenticated using ((select auth.uid()) = submitted_by) with check ((select auth.uid()) = submitted_by);
drop policy if exists "Members delete their own festival entries" on public.holiday_festival_entries;
create policy "Members delete their own festival entries" on public.holiday_festival_entries for delete to authenticated using ((select auth.uid()) = submitted_by);
drop policy if exists "Festival vote totals are public" on public.holiday_festival_votes;
create policy "Festival vote totals are public" on public.holiday_festival_votes for select to anon, authenticated using (true);
drop policy if exists "Members cast their own festival votes" on public.holiday_festival_votes;
create policy "Members cast their own festival votes" on public.holiday_festival_votes for insert to authenticated with check ((select auth.uid()) = voter_id);
revoke all on public.holiday_festival_entries from public, anon, authenticated;
grant select (id, festival_year, season, award_category, nominee_name, show_title, episode_title, episode_url, story, created_at) on public.holiday_festival_entries to anon, authenticated;
create index if not exists holiday_festival_entries_year_created_idx on public.holiday_festival_entries (festival_year, created_at desc);
create index if not exists holiday_festival_votes_entry_idx on public.holiday_festival_votes (entry_id);
create index if not exists holiday_festival_entries_year_season_idx on public.holiday_festival_entries (festival_year, season, created_at desc);
grant insert, update, delete on public.holiday_festival_entries to authenticated;
revoke all on public.holiday_festival_votes from public, anon, authenticated;
grant select (entry_id) on public.holiday_festival_votes to anon, authenticated;
grant insert (entry_id, voter_id) on public.holiday_festival_votes to authenticated;

-- Aggregated totals only: the invoker view reads the RLS-protected vote table
-- while exposing no voter identifiers.
create or replace view public.holiday_festival_vote_totals
with (security_invoker = true)
as
select entry_id, count(*)::integer as vote_count
from public.holiday_festival_votes
group by entry_id;
grant select on public.holiday_festival_vote_totals to anon, authenticated;
