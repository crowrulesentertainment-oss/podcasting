-- Phase 5.49: public results, finalist announcements, festival schedule and ceremony.
create table if not exists public.podcast_documentary_festival_results (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 project_id uuid not null references public.podcast_community_documentary_projects(id) on delete cascade,
 award_category text not null check(award_category in ('audience_choice','best_story','community_impact','best_sound')),
 vote_count integer not null default 0 check(vote_count >= 0), result_rank integer not null check(result_rank between 1 and 10000),
 finalized_at timestamptz not null default now(), unique(festival_id,project_id,award_category), unique(festival_id,award_category,result_rank)
);
create index if not exists documentary_festival_results_public_idx on public.podcast_documentary_festival_results(festival_id,award_category,result_rank);
alter table public.podcast_documentary_festival_results enable row level security;
revoke all on public.podcast_documentary_festival_results from public,anon,authenticated;
grant select on public.podcast_documentary_festival_results to anon,authenticated;
grant insert(festival_id,project_id,award_category,vote_count,result_rank) on public.podcast_documentary_festival_results to authenticated;
grant delete on public.podcast_documentary_festival_results to authenticated;
create policy documentary_festival_results_public_read on public.podcast_documentary_festival_results for select to anon using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.status in ('published','archived') and f.voting_closes_at is not null and f.voting_closes_at <= now()));
create policy documentary_festival_results_auth_read on public.podcast_documentary_festival_results for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and ((f.status in ('published','archived') and f.voting_closes_at is not null and f.voting_closes_at <= now()) or f.created_by=(select auth.uid()))));
create policy documentary_festival_results_insert on public.podcast_documentary_festival_results for insert to authenticated with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()) and f.status in ('published','archived') and f.voting_closes_at is not null and f.voting_closes_at <= now()) and exists(select 1 from public.podcast_documentary_festival_entries e where e.festival_id=podcast_documentary_festival_results.festival_id and e.project_id=podcast_documentary_festival_results.project_id));
create policy documentary_festival_results_delete on public.podcast_documentary_festival_results for delete to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));

create table if not exists public.podcast_documentary_festival_finalists (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 project_id uuid not null references public.podcast_community_documentary_projects(id) on delete cascade,
 award_category text not null check(award_category in ('audience_choice','best_story','community_impact','best_sound','jury_selection')),
 announcement text not null default '' check(length(announcement)<=1000), finalist_order integer not null default 0 check(finalist_order between 0 and 10000),
 announced_at timestamptz not null default now(), unique(festival_id,project_id,award_category)
);
create index if not exists documentary_festival_finalists_idx on public.podcast_documentary_festival_finalists(festival_id,award_category,finalist_order);
alter table public.podcast_documentary_festival_finalists enable row level security;
revoke all on public.podcast_documentary_festival_finalists from public,anon,authenticated;
grant select on public.podcast_documentary_festival_finalists to anon,authenticated;
grant insert(festival_id,project_id,award_category,announcement,finalist_order) on public.podcast_documentary_festival_finalists to authenticated;
grant delete on public.podcast_documentary_festival_finalists to authenticated;
create policy documentary_festival_finalists_public_read on public.podcast_documentary_festival_finalists for select to anon using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.status in ('published','archived') and f.voting_closes_at is not null and f.voting_closes_at <= now()));
create policy documentary_festival_finalists_auth_read on public.podcast_documentary_festival_finalists for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and ((f.status in ('published','archived') and f.voting_closes_at is not null and f.voting_closes_at <= now()) or f.created_by=(select auth.uid()))));
create policy documentary_festival_finalists_insert on public.podcast_documentary_festival_finalists for insert to authenticated with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()) and f.status in ('published','archived')) and exists(select 1 from public.podcast_documentary_festival_entries e where e.festival_id=podcast_documentary_festival_finalists.festival_id and e.project_id=podcast_documentary_festival_finalists.project_id));
create policy documentary_festival_finalists_delete on public.podcast_documentary_festival_finalists for delete to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));

create table if not exists public.podcast_documentary_festival_schedule (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 title text not null check(length(btrim(title)) between 2 and 160), description text not null default '' check(length(description)<=1600),
 event_type text not null default 'screening' check(event_type in ('screening','filmmaker_qa','panel','award_ceremony','closing')),
 starts_at timestamptz not null, ends_at timestamptz, location_label text not null default '' check(length(location_label)<=160),
 stream_url text, position integer not null default 0 check(position between 0 and 10000), created_at timestamptz not null default now(),
 check(ends_at is null or ends_at>starts_at), check(stream_url is null or stream_url ~ '^https://')
);
create index if not exists documentary_festival_schedule_idx on public.podcast_documentary_festival_schedule(festival_id,starts_at,position);
alter table public.podcast_documentary_festival_schedule enable row level security;
revoke all on public.podcast_documentary_festival_schedule from public,anon,authenticated;
grant select on public.podcast_documentary_festival_schedule to anon,authenticated;
grant insert(festival_id,title,description,event_type,starts_at,ends_at,location_label,stream_url,position) on public.podcast_documentary_festival_schedule to authenticated;
grant update(title,description,event_type,starts_at,ends_at,location_label,stream_url,position) on public.podcast_documentary_festival_schedule to authenticated;
grant delete on public.podcast_documentary_festival_schedule to authenticated;
create policy documentary_festival_schedule_public_read on public.podcast_documentary_festival_schedule for select to anon using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.status in ('published','archived')));
create policy documentary_festival_schedule_auth_read on public.podcast_documentary_festival_schedule for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and (f.status in ('published','archived') or f.created_by=(select auth.uid()))));
create policy documentary_festival_schedule_insert on public.podcast_documentary_festival_schedule for insert to authenticated with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
create policy documentary_festival_schedule_update on public.podcast_documentary_festival_schedule for update to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
create policy documentary_festival_schedule_delete on public.podcast_documentary_festival_schedule for delete to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())));
