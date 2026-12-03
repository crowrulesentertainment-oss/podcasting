-- Phase 5.42: cross-group storytelling collections and curated interview series.
create table if not exists public.podcast_community_story_series (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 5 and 140),
 description text not null default '' check(char_length(description)<=1200),
 cover_path text,
 visibility text not null default 'members' check(visibility in ('public','members')),
 status text not null default 'draft' check(status in ('draft','published','archived')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz
);
create index if not exists community_story_series_circle_status_idx on public.podcast_community_story_series(circle_id,status,created_at desc);
create table if not exists public.podcast_community_story_series_items (
 id uuid primary key default gen_random_uuid(),
 series_id uuid not null references public.podcast_community_story_series(id) on delete cascade,
 oral_history_id uuid not null references public.podcast_community_circle_oral_histories(id) on delete cascade,
 position integer not null default 0 check(position>=0), added_at timestamptz not null default now(), unique(series_id,oral_history_id)
);
create index if not exists community_story_series_items_series_position_idx on public.podcast_community_story_series_items(series_id,position);
alter table public.podcast_community_story_series enable row level security;
alter table public.podcast_community_story_series_items enable row level security;
revoke all on public.podcast_community_story_series from anon,authenticated;
revoke all on public.podcast_community_story_series_items from anon,authenticated;
grant select on public.podcast_community_story_series to anon,authenticated;
grant insert,update,delete on public.podcast_community_story_series to authenticated;
grant select on public.podcast_community_story_series_items to anon,authenticated;
grant insert,update,delete on public.podcast_community_story_series_items to authenticated;
create policy story_series_read on public.podcast_community_story_series for select to anon,authenticated using(
 (status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public=true))
 or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_story_series.circle_id and m.member_id=(select auth.uid()))
 or created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy story_series_insert on public.podcast_community_story_series for insert to authenticated with check(
 created_by=(select auth.uid()) and status='draft'
 and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_story_series.circle_id and m.member_id=(select auth.uid())));
create policy story_series_update on public.podcast_community_story_series for update to authenticated using(
 created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id))
 with check((created_by=(select auth.uid()) and status in ('draft','archived') or private.crowspace_is_circle_moderator_or_owner(circle_id)));
create policy story_series_delete on public.podcast_community_story_series for delete to authenticated using(
 created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy story_series_items_read on public.podcast_community_story_series_items for select to anon,authenticated using(
 exists(select 1 from public.podcast_community_story_series s where s.id=series_id));
create policy story_series_items_insert on public.podcast_community_story_series_items for insert to authenticated with check(
 exists(select 1 from public.podcast_community_story_series s join public.podcast_community_circle_oral_histories h on h.id=oral_history_id
 where s.id=series_id and s.circle_id=h.circle_id and h.status='published'
 and (s.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(s.circle_id))));
create policy story_series_items_update on public.podcast_community_story_series_items for update to authenticated using(
 exists(select 1 from public.podcast_community_story_series s where s.id=series_id and (s.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(s.circle_id))))
 with check(exists(select 1 from public.podcast_community_story_series s join public.podcast_community_circle_oral_histories h on h.id=oral_history_id
 where s.id=series_id and s.circle_id=h.circle_id and h.status='published'
 and (s.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(s.circle_id))));
create policy story_series_items_delete on public.podcast_community_story_series_items for delete to authenticated using(
 exists(select 1 from public.podcast_community_story_series s where s.id=series_id and (s.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(s.circle_id))));
