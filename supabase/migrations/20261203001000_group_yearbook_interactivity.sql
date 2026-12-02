-- Phase 5.38: interactive yearbooks, media embeds and reader reactions
alter table public.podcast_community_circle_memories
 add column if not exists media_url text;
alter table public.podcast_community_circle_memories
 add constraint circle_memory_media_url_safe check(media_url is null or (
   media_url ~* '^https://(www\.)?(youtube\.com/watch\?v=[A-Za-z0-9_-]{6,}|youtu\.be/[A-Za-z0-9_-]{6,}|vimeo\.com/[0-9]+|soundcloud\.com/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+|open\.spotify\.com/(episode|track)/[A-Za-z0-9]+)([?&/].*)?$'
 ));
create table if not exists public.podcast_community_circle_yearbook_reactions(
 id uuid primary key default gen_random_uuid(),
 yearbook_id uuid not null references public.podcast_community_circle_yearbooks(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction text not null check(reaction in ('love','inspiring','nostalgia')),
 created_at timestamptz not null default now(),
 unique(yearbook_id,user_id)
);
create index if not exists circle_yearbook_reactions_book_idx on public.podcast_community_circle_yearbook_reactions(yearbook_id,reaction);
alter table public.podcast_community_circle_yearbook_reactions enable row level security;
revoke all on public.podcast_community_circle_yearbook_reactions from anon,authenticated;
grant select,insert,delete on public.podcast_community_circle_yearbook_reactions to authenticated;
create policy circle_yearbook_reactions_read on public.podcast_community_circle_yearbook_reactions for select to authenticated using (
 exists(select 1 from public.podcast_community_circle_yearbooks y join public.podcast_community_circles c on c.id=y.circle_id
 where y.id=yearbook_id and y.status='published' and (
 (y.visibility='public' and c.is_public) or
 (y.visibility='members' and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=y.circle_id and m.member_id=(select auth.uid()))))
));
create policy circle_yearbook_reactions_insert on public.podcast_community_circle_yearbook_reactions for insert to authenticated with check (
 user_id=(select auth.uid()) and exists(select 1 from public.podcast_community_circle_yearbooks y join public.podcast_community_circles c on c.id=y.circle_id
 where y.id=yearbook_id and y.status='published' and (
 (y.visibility='public' and c.is_public) or
 (y.visibility='members' and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=y.circle_id and m.member_id=(select auth.uid()))))
));
create policy circle_yearbook_reactions_delete on public.podcast_community_circle_yearbook_reactions for delete to authenticated using(user_id=(select auth.uid()));
