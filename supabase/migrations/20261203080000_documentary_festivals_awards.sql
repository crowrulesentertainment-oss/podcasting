-- Phase 5.48: Documentary festivals, listening collections, voting and awards.
create table if not exists public.podcast_documentary_festivals (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 title text not null check (length(btrim(title)) between 3 and 160),
 description text not null default '' check (length(description)<=3000),
 theme text not null default 'Community Stories' check (length(theme)<=120),
 festival_type text not null default 'themed' check (festival_type in ('themed','annual')),
 season_year integer,
 starts_at timestamptz, ends_at timestamptz,
 voting_opens_at timestamptz, voting_closes_at timestamptz,
 status text not null default 'draft' check(status in ('draft','published','archived')),
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(ends_at is null or starts_at is null or ends_at>starts_at),
 check(voting_closes_at is null or voting_opens_at is null or voting_closes_at>voting_opens_at),
 check((festival_type='annual' and season_year between 2020 and 2100) or (festival_type='themed' and season_year is null))
);
create unique index if not exists documentary_festival_annual_year_uq on public.podcast_documentary_festivals(season_year) where festival_type='annual';
create index if not exists documentary_festivals_public_schedule_idx on public.podcast_documentary_festivals(status,starts_at desc);
alter table public.podcast_documentary_festivals enable row level security;
revoke all on public.podcast_documentary_festivals from public,anon,authenticated;
grant select on public.podcast_documentary_festivals to anon,authenticated;
grant insert(slug,title,description,theme,festival_type,season_year,starts_at,ends_at,voting_opens_at,voting_closes_at,status,created_by) on public.podcast_documentary_festivals to authenticated;
grant update(title,description,theme,starts_at,ends_at,voting_opens_at,voting_closes_at,status,updated_at) on public.podcast_documentary_festivals to authenticated;
grant delete on public.podcast_documentary_festivals to authenticated;
create policy documentary_festivals_public_read on public.podcast_documentary_festivals for select to anon using(status='published');
create policy documentary_festivals_auth_read on public.podcast_documentary_festivals for select to authenticated using(status='published' or created_by=(select auth.uid()));
create policy documentary_festivals_insert on public.podcast_documentary_festivals for insert to authenticated with check(created_by=(select auth.uid()));
create policy documentary_festivals_update on public.podcast_documentary_festivals for update to authenticated using(created_by=(select auth.uid())) with check(created_by=(select auth.uid()));
create policy documentary_festivals_delete on public.podcast_documentary_festivals for delete to authenticated using(created_by=(select auth.uid()));

create table if not exists public.podcast_documentary_festival_entries (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 project_id uuid not null references public.podcast_community_documentary_projects(id) on delete cascade,
 position integer not null default 0 check(position between 0 and 10000),
 collection_label text not null default 'Official Selection' check(length(collection_label) between 1 and 100),
 created_at timestamptz not null default now(), unique(festival_id,project_id)
);
create index if not exists documentary_festival_entries_order_idx on public.podcast_documentary_festival_entries(festival_id,position,created_at);
alter table public.podcast_documentary_festival_entries enable row level security;
revoke all on public.podcast_documentary_festival_entries from public,anon,authenticated;
grant select on public.podcast_documentary_festival_entries to anon,authenticated;
grant insert(festival_id,project_id,position,collection_label) on public.podcast_documentary_festival_entries to authenticated;
grant update(position,collection_label) on public.podcast_documentary_festival_entries to authenticated;
grant delete on public.podcast_documentary_festival_entries to authenticated;
create policy documentary_festival_entries_public_read on public.podcast_documentary_festival_entries for select to anon using(exists(select 1 from public.podcast_documentary_festivals f join public.podcast_community_documentary_projects d on d.id=project_id where f.id=festival_id and f.status='published' and d.status='published' and d.visibility='public'));
create policy documentary_festival_entries_auth_read on public.podcast_documentary_festival_entries for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f join public.podcast_community_documentary_projects d on d.id=podcast_documentary_festival_entries.project_id where f.id=podcast_documentary_festival_entries.festival_id and (f.status='published' or f.created_by=(select auth.uid())) and d.status='published' and d.visibility='public'));
create policy documentary_festival_entries_insert on public.podcast_documentary_festival_entries for insert to authenticated with check(exists(select 1 from public.podcast_documentary_festivals f join public.podcast_community_documentary_projects d on d.id=podcast_documentary_festival_entries.project_id where f.id=podcast_documentary_festival_entries.festival_id and f.created_by=(select auth.uid()) and f.status='draft' and d.status='published' and d.visibility='public'));
create policy documentary_festival_entries_update on public.podcast_documentary_festival_entries for update to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()) and f.status='draft')) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()) and f.status='draft'));
create policy documentary_festival_entries_delete on public.podcast_documentary_festival_entries for delete to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()) and f.status='draft'));

create table if not exists public.podcast_documentary_festival_votes (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 project_id uuid not null references public.podcast_community_documentary_projects(id) on delete cascade,
 voter_id uuid not null references auth.users(id) on delete cascade,
 award_category text not null default 'audience_choice' check(award_category in ('audience_choice','best_story','community_impact','best_sound')),
 created_at timestamptz not null default now(), unique(festival_id,voter_id,award_category)
);
create index if not exists documentary_festival_votes_tally_idx on public.podcast_documentary_festival_votes(festival_id,project_id,award_category);
alter table public.podcast_documentary_festival_votes enable row level security;
revoke all on public.podcast_documentary_festival_votes from public,anon,authenticated;
grant select on public.podcast_documentary_festival_votes to authenticated;
grant insert(festival_id,project_id,voter_id,award_category) on public.podcast_documentary_festival_votes to authenticated;
grant delete on public.podcast_documentary_festival_votes to authenticated;
create policy documentary_festival_votes_private_read on public.podcast_documentary_festival_votes for select to authenticated using(voter_id=(select auth.uid()) or exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
create policy documentary_festival_votes_insert on public.podcast_documentary_festival_votes for insert to authenticated with check(voter_id=(select auth.uid()) and exists(select 1 from public.podcast_documentary_festivals f join public.podcast_documentary_festival_entries fe on fe.festival_id=f.id and fe.project_id=podcast_documentary_festival_votes.project_id join public.podcast_community_documentary_projects d on d.id=fe.project_id where f.id=podcast_documentary_festival_votes.festival_id and f.status='published' and f.voting_opens_at is not null and f.voting_closes_at is not null and now() between f.voting_opens_at and f.voting_closes_at and d.status='published' and d.visibility='public' and d.created_by<>(select auth.uid())));
create policy documentary_festival_votes_delete on public.podcast_documentary_festival_votes for delete to authenticated using(voter_id=(select auth.uid()) and exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.voting_closes_at>now()));

create table if not exists public.podcast_documentary_festival_awards (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 project_id uuid not null references public.podcast_community_documentary_projects(id) on delete cascade,
 award_category text not null check(award_category in ('audience_choice','best_story','community_impact','best_sound','jury_selection')),
 award_title text not null check(length(btrim(award_title)) between 2 and 120),
 citation text not null default '' check(length(citation)<=1000),
 awarded_at timestamptz not null default now(), unique(festival_id,award_category)
);
alter table public.podcast_documentary_festival_awards enable row level security;
revoke all on public.podcast_documentary_festival_awards from public,anon,authenticated;
grant select on public.podcast_documentary_festival_awards to anon,authenticated;
grant insert(festival_id,project_id,award_category,award_title,citation) on public.podcast_documentary_festival_awards to authenticated;
grant update(project_id,award_title,citation) on public.podcast_documentary_festival_awards to authenticated;
grant delete on public.podcast_documentary_festival_awards to authenticated;
create policy documentary_festival_awards_public_read on public.podcast_documentary_festival_awards for select to anon using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.status in ('published','archived')));
create policy documentary_festival_awards_auth_read on public.podcast_documentary_festival_awards for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and (f.status in ('published','archived') or f.created_by=(select auth.uid()))));
create policy documentary_festival_awards_insert on public.podcast_documentary_festival_awards for insert to authenticated with check(exists(select 1 from public.podcast_documentary_festivals f join public.podcast_documentary_festival_entries e on e.festival_id=f.id and e.project_id=podcast_documentary_festival_awards.project_id where f.id=podcast_documentary_festival_awards.festival_id and f.created_by=(select auth.uid()) and f.status='published' and (f.voting_closes_at is null or f.voting_closes_at<now())));
create policy documentary_festival_awards_update on public.podcast_documentary_festival_awards for update to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
create policy documentary_festival_awards_delete on public.podcast_documentary_festival_awards for delete to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));

create table if not exists public.podcast_documentary_festival_filmmakers (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 display_title text not null default 'Featured filmmaker' check(length(display_title) between 2 and 100),
 biography text not null default '' check(length(biography)<=1600),
 featured_order integer not null default 0 check(featured_order between 0 and 1000),
 created_at timestamptz not null default now(), unique(festival_id,user_id)
);
alter table public.podcast_documentary_festival_filmmakers enable row level security;
revoke all on public.podcast_documentary_festival_filmmakers from public,anon,authenticated;
grant select on public.podcast_documentary_festival_filmmakers to anon,authenticated;
grant insert(festival_id,user_id,display_title,biography,featured_order) on public.podcast_documentary_festival_filmmakers to authenticated;
grant update(display_title,biography,featured_order) on public.podcast_documentary_festival_filmmakers to authenticated;
grant delete on public.podcast_documentary_festival_filmmakers to authenticated;
create policy documentary_festival_filmmakers_public_read on public.podcast_documentary_festival_filmmakers for select to anon using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.status in ('published','archived')));
create policy documentary_festival_filmmakers_auth_read on public.podcast_documentary_festival_filmmakers for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and (f.status in ('published','archived') or f.created_by=(select auth.uid()))));
create policy documentary_festival_filmmakers_insert on public.podcast_documentary_festival_filmmakers for insert to authenticated with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_filmmakers.festival_id and f.created_by=(select auth.uid())) and exists(select 1 from public.podcast_documentary_festival_entries e join public.podcast_community_documentary_projects d on d.id=e.project_id where e.festival_id=podcast_documentary_festival_filmmakers.festival_id and d.created_by=podcast_documentary_festival_filmmakers.user_id));
create policy documentary_festival_filmmakers_update on public.podcast_documentary_festival_filmmakers for update to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
create policy documentary_festival_filmmakers_delete on public.podcast_documentary_festival_filmmakers for delete to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
