-- Secure CrowRules Podcasting Awards nominations, settings, and voting.
-- Pending submissions are visible only to their submitter and active administrators.
-- Public reads are limited to approved entries and finalists.

alter table public.holiday_festival_entries enable row level security;
alter table public.holiday_festival_votes enable row level security;
alter table public.holiday_festival_settings enable row level security;

drop policy if exists "Festival entries are public" on public.holiday_festival_entries;
drop policy if exists "Members update their own festival entries" on public.holiday_festival_entries;
drop policy if exists "Members delete their own festival entries" on public.holiday_festival_entries;
drop policy if exists "Members read their own festival entries" on public.holiday_festival_entries;
drop policy if exists "Festival administrators read entries" on public.holiday_festival_entries;

create policy "Public can read approved awards entries"
on public.holiday_festival_entries for select to anon, authenticated
using (moderation_status in ('approved','finalist'));

create policy "Members read their own festival entries"
on public.holiday_festival_entries for select to authenticated
using ((select auth.uid()) = submitted_by);

create policy "Festival administrators read entries"
on public.holiday_festival_entries for select to authenticated
using (exists (
  select 1 from public.cr_admins a
  where a.user_id = (select auth.uid())
    and a.is_active = true
    and lower(a.role) in ('admin','owner','super_admin')
));

drop policy if exists "Members submit their own festival entries" on public.holiday_festival_entries;
create policy "Members submit their own festival entries"
on public.holiday_festival_entries for insert to authenticated
with check (
  (select auth.uid()) = submitted_by
  and moderation_status = 'pending'
  and is_winner = false
);

create policy "Members delete their own pending festival entries"
on public.holiday_festival_entries for delete to authenticated
using (
  (select auth.uid()) = submitted_by
  and moderation_status = 'pending'
);

drop policy if exists "Members cast their own festival votes" on public.holiday_festival_votes;
create policy "Members cast votes for open finalists"
on public.holiday_festival_votes for insert to authenticated
with check (
  (select auth.uid()) = voter_id
  and exists (
    select 1
    from public.holiday_festival_entries e
    join public.holiday_festival_settings s
      on s.festival_year = e.festival_year
    where e.id = entry_id
      and e.moderation_status = 'finalist'
      and e.is_winner = false
      and s.voting_open = true
  )
);

revoke all on table public.holiday_festival_entries from public, anon, authenticated;
revoke select (id, festival_year, season, award_category, nominee_name, show_title, episode_title, episode_url, story, submitted_by, created_at, moderation_status, admin_note, reviewed_by, reviewed_at, is_winner, winner_announced_at)
  on table public.holiday_festival_entries from public, anon, authenticated;
revoke insert (id, festival_year, season, award_category, nominee_name, show_title, episode_title, episode_url, story, submitted_by, created_at, moderation_status, admin_note, reviewed_by, reviewed_at, is_winner, winner_announced_at)
  on table public.holiday_festival_entries from public, anon, authenticated;
revoke update (id, festival_year, season, award_category, nominee_name, show_title, episode_title, episode_url, story, submitted_by, created_at, moderation_status, admin_note, reviewed_by, reviewed_at, is_winner, winner_announced_at)
  on table public.holiday_festival_entries from public, anon, authenticated;
grant select (id, festival_year, award_category, nominee_name, show_title, episode_title, episode_url, story, created_at, moderation_status, is_winner)
  on table public.holiday_festival_entries to anon, authenticated;
grant select (submitted_by) on table public.holiday_festival_entries to authenticated;
grant insert (festival_year, season, award_category, nominee_name, show_title, episode_title, episode_url, story, submitted_by)
  on table public.holiday_festival_entries to authenticated;
grant update (moderation_status, reviewed_by, reviewed_at, is_winner, winner_announced_at)
  on table public.holiday_festival_entries to authenticated;
grant delete on table public.holiday_festival_entries to authenticated;

revoke all on table public.holiday_festival_votes from public, anon, authenticated;
revoke select (id, entry_id, voter_id, created_at) on table public.holiday_festival_votes from public, anon, authenticated;
revoke insert (id, entry_id, voter_id, created_at) on table public.holiday_festival_votes from public, anon, authenticated;
grant select (entry_id) on table public.holiday_festival_votes to anon, authenticated;
grant insert (entry_id, voter_id) on table public.holiday_festival_votes to authenticated;

revoke all on table public.holiday_festival_settings from public, anon, authenticated;
revoke select (festival_year, nominations_open, voting_open, ceremony_date, announcement, updated_by, updated_at)
  on table public.holiday_festival_settings from public, anon, authenticated;
grant select (festival_year, nominations_open, voting_open, ceremony_date, announcement, updated_at)
  on table public.holiday_festival_settings to anon, authenticated;
grant insert, update on table public.holiday_festival_settings to authenticated;
