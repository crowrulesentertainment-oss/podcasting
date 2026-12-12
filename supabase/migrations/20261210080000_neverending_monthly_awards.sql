create table if not exists public.neverending_award_nominations (
 id uuid primary key default gen_random_uuid(),
 period_start date not null,
 category text not null check (category in ('voice_of_month','story_of_month','ensemble_of_month')),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 nominee_id uuid not null references auth.users(id) on delete cascade,
 nominated_by uuid not null references auth.users(id) on delete cascade default auth.uid(),
 vote_count integer not null default 0 check (vote_count >= 0),
 created_at timestamptz not null default now(),
 constraint neverending_award_nomination_month check (extract(day from period_start)=1),
 constraint neverending_award_nomination_unique unique(period_start,category,project_id,nominee_id)
);
create index if not exists neverending_award_period_idx on public.neverending_award_nominations(period_start desc,category,vote_count desc);
alter table public.neverending_award_nominations enable row level security;
grant select on public.neverending_award_nominations to anon,authenticated;
grant insert on public.neverending_award_nominations to authenticated;
create policy "Public can view NeverEnding award nominations" on public.neverending_award_nominations for select to anon,authenticated using (true);
create policy "Members can nominate public NeverEnding contributors" on public.neverending_award_nominations for insert to authenticated with check (
 nominated_by=(select auth.uid()) and period_start=date_trunc('month',now())::date
 and exists(select 1 from public.neverending_projects p where p.id=neverending_award_nominations.project_id and p.visibility='public' and p.status in ('active','completed'))
 and exists(select 1 from public.neverending_segments s join public.neverending_projects p on p.id=s.project_id where s.project_id=neverending_award_nominations.project_id and s.creator_id=neverending_award_nominations.nominee_id and s.status='published' and p.visibility='public' and p.status in ('active','completed'))
);
create table if not exists public.neverending_award_votes (
 id uuid primary key default gen_random_uuid(),
 nomination_id uuid not null references public.neverending_award_nominations(id) on delete cascade,
 voter_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
 period_start date not null,
 category text not null check(category in ('voice_of_month','story_of_month','ensemble_of_month')),
 created_at timestamptz not null default now()
);
create unique index if not exists neverending_award_one_vote_per_category on public.neverending_award_votes(period_start,category,voter_id);
alter table public.neverending_award_votes enable row level security;
grant insert on public.neverending_award_votes to authenticated;
create policy "Members can vote once per nomination" on public.neverending_award_votes for insert to authenticated with check (
 voter_id=(select auth.uid()) and period_start=date_trunc('month',now())::date
 and exists(select 1 from public.neverending_award_nominations n where n.id=nomination_id and n.period_start=neverending_award_votes.period_start and n.category=neverending_award_votes.category)
);
create or replace function public.neverending_increment_award_vote()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 update public.neverending_award_nominations set vote_count=vote_count+1 where id=new.nomination_id;
 return new;
end;
$$;
revoke all on function public.neverending_increment_award_vote() from public,anon,authenticated;
create trigger neverending_award_vote_count after insert on public.neverending_award_votes
for each row execute function public.neverending_increment_award_vote();
