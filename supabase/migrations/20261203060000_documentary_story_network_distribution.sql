create table if not exists public.podcast_community_documentary_distributions (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null unique references public.podcast_community_documentary_projects(id) on delete cascade,
 episode_id uuid not null unique references public.podcast_episodes(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create index if not exists documentary_distributions_episode_idx on public.podcast_community_documentary_distributions(episode_id);
alter table public.podcast_community_documentary_distributions enable row level security;
revoke all on public.podcast_community_documentary_distributions from public, anon, authenticated;
grant select on public.podcast_community_documentary_distributions to anon, authenticated;
grant insert, delete on public.podcast_community_documentary_distributions to authenticated;
drop policy if exists documentary_distribution_public_read on public.podcast_community_documentary_distributions;
create policy documentary_distribution_public_read on public.podcast_community_documentary_distributions for select to anon
using (exists (
 select 1 from public.podcast_community_documentary_projects d
 join public.podcast_community_circles c on c.id=d.circle_id
 join public.podcast_episodes e on e.id=podcast_community_documentary_distributions.episode_id
 join public.podcasts p on p.id=e.podcast_id
 where d.id=podcast_community_documentary_distributions.project_id
 and d.status='published' and d.visibility='public' and c.is_public=true
 and e.status='published' and e.is_published=true and e.is_active=true and e.access_level='free'
 and p.status='published'
));
drop policy if exists documentary_distribution_member_read on public.podcast_community_documentary_distributions;
create policy documentary_distribution_member_read on public.podcast_community_documentary_distributions for select to authenticated
using (
 created_by=(select auth.uid())
 or exists (
  select 1 from public.podcast_community_documentary_projects d
  join public.podcast_community_circle_members m on m.circle_id=d.circle_id and m.member_id=(select auth.uid())
  where d.id=podcast_community_documentary_distributions.project_id
 )
 or exists (
  select 1 from public.podcast_community_documentary_projects d
  join public.podcast_community_circles c on c.id=d.circle_id
  where d.id=podcast_community_documentary_distributions.project_id
  and (c.owner_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(d.circle_id))
 )
 or exists (
  select 1 from public.podcast_episodes e
  join public.podcast_creators pc on pc.podcast_id=e.podcast_id
  where e.id=podcast_community_documentary_distributions.episode_id
  and pc.user_id=(select auth.uid()) and pc.can_manage=true
 )
);
drop policy if exists documentary_distribution_creator_insert on public.podcast_community_documentary_distributions;
create policy documentary_distribution_creator_insert on public.podcast_community_documentary_distributions for insert to authenticated
with check (
 created_by=(select auth.uid())
 and exists (
  select 1 from public.podcast_community_documentary_projects d
  join public.podcast_community_circle_members m on m.circle_id=d.circle_id and m.member_id=(select auth.uid())
  where d.id=project_id and d.created_by=(select auth.uid())
   and d.status='published'
 )
 and exists (
  select 1 from public.podcast_episodes e
  join public.podcast_creators pc on pc.podcast_id=e.podcast_id
  where e.id=episode_id and pc.user_id=(select auth.uid()) and pc.can_manage=true
   and e.access_level='free' and e.status in ('draft','published','scheduled')
 )
);
drop policy if exists documentary_distribution_creator_delete on public.podcast_community_documentary_distributions;
create policy documentary_distribution_creator_delete on public.podcast_community_documentary_distributions for delete to authenticated
using (created_by=(select auth.uid()));
