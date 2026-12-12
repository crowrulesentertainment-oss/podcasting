create table if not exists public.neverending_creator_challenges (
 id uuid primary key default gen_random_uuid(),period_start date not null,title text not null,prompt text not null,
 challenge_type text not null check(challenge_type in ('solo','collaborative')),
 reward_description text not null default 'Verified participation badge',
 status text not null default 'active' check(status in ('draft','active','closed')),created_at timestamptz not null default now(),
 constraint neverending_challenge_month check(extract(day from period_start)=1),constraint neverending_challenge_period_unique unique(period_start)
);
create table if not exists public.neverending_challenge_entries (
 id uuid primary key default gen_random_uuid(),challenge_id uuid not null references public.neverending_creator_challenges(id) on delete cascade,
 creator_id uuid not null references auth.users(id) on delete cascade,project_id uuid not null references public.neverending_projects(id) on delete cascade,
 segment_id uuid not null references public.neverending_segments(id) on delete cascade,created_at timestamptz not null default now(),
 constraint neverending_challenge_creator_once unique(challenge_id,creator_id),constraint neverending_challenge_segment_once unique(challenge_id,segment_id)
);
create index if not exists neverending_challenge_entries_project_idx on public.neverending_challenge_entries(project_id);
alter table public.neverending_creator_challenges enable row level security;alter table public.neverending_challenge_entries enable row level security;
grant select on public.neverending_creator_challenges to anon,authenticated;grant select on public.neverending_challenge_entries to anon,authenticated;grant insert on public.neverending_challenge_entries to authenticated;
create policy "Public can read NeverEnding challenges" on public.neverending_creator_challenges for select to anon,authenticated using(status in ('active','closed'));
create policy "Public can read challenge participation" on public.neverending_challenge_entries for select to anon,authenticated using(true);
create policy "Creators can submit verified challenge entries" on public.neverending_challenge_entries for insert to authenticated with check(
 creator_id=(select auth.uid()) and exists(select 1 from public.neverending_creator_challenges c where c.id=challenge_id and c.status='active' and c.period_start=date_trunc('month',now())::date)
 and exists(select 1 from public.neverending_projects p where p.id=project_id and p.visibility='public' and p.status in ('active','completed'))
 and exists(select 1 from public.neverending_segments s where s.id=segment_id and s.project_id=project_id and s.creator_id=(select auth.uid()) and s.status='published')
);
insert into public.podcast_badge_catalog(badge_key,name,description,category,icon,scope,is_active,display_order) values
('ne_challenge_first','Challenge Accepted','Published your first verified NeverEnding challenge entry.','neverending','flag','creator',true,510),
('ne_challenge_regular','Challenge Regular','Completed three different NeverEnding creator challenges.','neverending','calendar-check','creator',true,511),
('ne_challenge_champion','Challenge Champion','Completed six different NeverEnding creator challenges.','neverending','trophy','creator',true,512)
on conflict(badge_key) do update set name=excluded.name,description=excluded.description,category=excluded.category,icon=excluded.icon,scope=excluded.scope,is_active=true;
create or replace function public.neverending_award_challenge_badges() returns trigger language plpgsql security definer set search_path='' as $$
declare completed_count integer;
begin
 insert into public.podcast_creator_badges(user_id,badge_key,metadata) values(new.creator_id,'ne_challenge_first',jsonb_build_object('source','neverending_challenge','is_public',true)) on conflict(user_id,badge_key) do nothing;
 select count(distinct e.challenge_id)::integer into completed_count from public.neverending_challenge_entries e where e.creator_id=new.creator_id;
 if completed_count>=3 then insert into public.podcast_creator_badges(user_id,badge_key,metadata) values(new.creator_id,'ne_challenge_regular',jsonb_build_object('source','neverending_challenge','is_public',true,'verified_challenges',completed_count)) on conflict(user_id,badge_key) do nothing;end if;
 if completed_count>=6 then insert into public.podcast_creator_badges(user_id,badge_key,metadata) values(new.creator_id,'ne_challenge_champion',jsonb_build_object('source','neverending_challenge','is_public',true,'verified_challenges',completed_count)) on conflict(user_id,badge_key) do nothing;end if;
 return new;
end;$$;
revoke all on function public.neverending_award_challenge_badges() from public,anon,authenticated;
drop trigger if exists neverending_challenge_badge_awards on public.neverending_challenge_entries;
create trigger neverending_challenge_badge_awards after insert on public.neverending_challenge_entries for each row execute function public.neverending_award_challenge_badges();
insert into public.neverending_creator_challenges(period_start,title,prompt,challenge_type,reward_description,status)
values(date_trunc('month',current_date)::date,'The Unexpected Connection','Write and record a scene in which two characters who should never meet discover that they share one important memory. Continue an existing public NeverEnding story, leave a meaningful handoff for the next creator, and keep the story moving.','collaborative','Earn the Challenge Accepted badge; returning creators can unlock Challenge Regular and Challenge Champion.','active')
on conflict(period_start) do nothing;