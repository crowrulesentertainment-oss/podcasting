-- Phase 5.36: group memories and annual yearbooks
create table if not exists public.podcast_community_circle_memories (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade, event_id uuid references public.podcast_community_circle_events(id) on delete set null,
 memory_kind text not null default 'story' check(memory_kind in ('story','photo','event','highlight')),
 title text not null check(char_length(btrim(title)) between 3 and 100), story text not null default '' check(char_length(story)<=2000),
 media_path text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint circle_memory_media_path_shape check(media_path is null or media_path like circle_id::text||'/'||author_id::text||'/%')
);
create index if not exists circle_memories_circle_created_idx on public.podcast_community_circle_memories(circle_id,created_at desc);
alter table public.podcast_community_circle_memories enable row level security;
revoke all on public.podcast_community_circle_memories from anon,authenticated;
grant select,insert,update,delete on public.podcast_community_circle_memories to authenticated;
grant select on public.podcast_community_circle_memories to anon;
create policy circle_memories_read_public_or_members on public.podcast_community_circle_memories for select to authenticated using (
 exists(select 1 from public.podcast_community_circles c where c.id=circle_id and (c.is_public or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=c.id and m.member_id=(select auth.uid()))))
);
create policy circle_memories_public_anon on public.podcast_community_circle_memories for select to anon using(exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public));
create policy circle_memories_member_insert on public.podcast_community_circle_memories for insert to authenticated with check (
 author_id=(select auth.uid()) and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=circle_id and m.member_id=(select auth.uid()))
 and (event_id is null or exists(select 1 from public.podcast_community_circle_events e where e.id=event_id and e.circle_id=circle_id))
);
create policy circle_memories_author_or_leader_update on public.podcast_community_circle_memories for update to authenticated
 using(author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id))
 with check((author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id))
 and (event_id is null or exists(select 1 from public.podcast_community_circle_events e where e.id=event_id and e.circle_id=circle_id)));
create policy circle_memories_author_or_leader_delete on public.podcast_community_circle_memories for delete to authenticated
 using(author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
grant update(title,story,media_path,event_id,memory_kind,updated_at) on public.podcast_community_circle_memories to authenticated;

create table if not exists public.podcast_community_circle_yearbooks (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete restrict, year integer not null check(year between 2000 and 2200),
 title text not null check(char_length(btrim(title)) between 3 and 100), introduction text not null default '' check(char_length(introduction)<=1200),
 status text not null default 'draft' check(status in ('draft','published')), published_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(circle_id,year)
);
create index if not exists circle_yearbooks_circle_year_idx on public.podcast_community_circle_yearbooks(circle_id,year desc);
alter table public.podcast_community_circle_yearbooks enable row level security;
revoke all on public.podcast_community_circle_yearbooks from anon,authenticated;
grant select,insert,update,delete on public.podcast_community_circle_yearbooks to authenticated;
grant select on public.podcast_community_circle_yearbooks to anon;
create policy circle_yearbooks_read_published_or_leader on public.podcast_community_circle_yearbooks for select to authenticated using (
 (status='published' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and
  (c.is_public or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=c.id and m.member_id=(select auth.uid())))))
 or private.crowspace_is_circle_moderator_or_owner(circle_id)
);
create policy circle_yearbooks_public_anon on public.podcast_community_circle_yearbooks for select to anon using(
 status='published' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public)
);
create policy circle_yearbooks_leader_insert on public.podcast_community_circle_yearbooks for insert to authenticated
 with check(created_by=(select auth.uid()) and private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy circle_yearbooks_leader_update on public.podcast_community_circle_yearbooks for update to authenticated
 using(private.crowspace_is_circle_moderator_or_owner(circle_id)) with check(private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy circle_yearbooks_leader_delete on public.podcast_community_circle_yearbooks for delete to authenticated
 using(private.crowspace_is_circle_moderator_or_owner(circle_id));
grant update(title,introduction,status,published_at,updated_at) on public.podcast_community_circle_yearbooks to authenticated;

create table if not exists public.podcast_community_circle_yearbook_items (
 id uuid primary key default gen_random_uuid(), yearbook_id uuid not null references public.podcast_community_circle_yearbooks(id) on delete cascade,
 memory_id uuid not null references public.podcast_community_circle_memories(id) on delete cascade,
 section_title text not null default 'Community memories' check(char_length(btrim(section_title)) between 2 and 60),
 caption text not null default '' check(char_length(caption)<=300), sort_order integer not null default 0, created_at timestamptz not null default now(),
 unique(yearbook_id,memory_id)
);
create index if not exists circle_yearbook_items_order_idx on public.podcast_community_circle_yearbook_items(yearbook_id,sort_order,created_at);
alter table public.podcast_community_circle_yearbook_items enable row level security;
revoke all on public.podcast_community_circle_yearbook_items from anon,authenticated;
grant select,insert,update,delete on public.podcast_community_circle_yearbook_items to authenticated;
grant select on public.podcast_community_circle_yearbook_items to anon;
create policy circle_yearbook_items_read_visible_yearbook on public.podcast_community_circle_yearbook_items for select to authenticated
 using(exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id));
create policy circle_yearbook_items_public_anon on public.podcast_community_circle_yearbook_items for select to anon
 using(exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id));
create policy circle_yearbook_items_leader_insert on public.podcast_community_circle_yearbook_items for insert to authenticated with check(
 exists(select 1 from public.podcast_community_circle_yearbooks y join public.podcast_community_circle_memories m on m.id=memory_id
  where y.id=yearbook_id and y.circle_id=m.circle_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id))
);
create policy circle_yearbook_items_leader_update on public.podcast_community_circle_yearbook_items for update to authenticated
 using(exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id)))
 with check(exists(select 1 from public.podcast_community_circle_yearbooks y join public.podcast_community_circle_memories m on m.id=memory_id
  where y.id=yearbook_id and y.circle_id=m.circle_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id)));
create policy circle_yearbook_items_leader_delete on public.podcast_community_circle_yearbook_items for delete to authenticated
 using(exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id)));

-- Correct public-group media reads to resolve the circle from the first storage path segment.
drop policy if exists "Public group media is viewable" on storage.objects;
create policy "Public group media is viewable" on storage.objects
for select to anon,authenticated using (
 bucket_id='podcast-group-media'
 and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and exists(select 1 from public.podcast_community_circles c where c.id=((storage.foldername(name))[1])::uuid and c.is_public)
);
