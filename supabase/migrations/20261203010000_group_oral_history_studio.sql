-- Phase 5.41: member-submitted oral histories with consent and editorial review.
create table if not exists public.podcast_community_circle_oral_histories (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 5 and 120), summary text not null default '' check(char_length(summary)<=600),
 transcript text not null default '' check(char_length(transcript)<=30000), media_path text,
 duration_seconds integer check(duration_seconds is null or duration_seconds between 1 and 14400),
 visibility text not null default 'members' check(visibility in ('public','members')),
 status text not null default 'pending' check(status in ('draft','pending','published','rejected')),
 consent_confirmed boolean not null default false check(consent_confirmed),
 consent_statement text not null check(char_length(btrim(consent_statement)) between 20 and 500),
 consent_recorded_at timestamptz not null default now(), reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz, reviewer_note text not null default '' check(char_length(reviewer_note)<=500),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint circle_oral_history_media_path_shape check(media_path is null or media_path like circle_id::text||'/'||author_id::text||'/%')
);
create index if not exists circle_oral_histories_circle_status_created_idx on public.podcast_community_circle_oral_histories(circle_id,status,created_at desc);
create index if not exists circle_oral_histories_author_created_idx on public.podcast_community_circle_oral_histories(author_id,created_at desc);
alter table public.podcast_community_circle_oral_histories enable row level security;
revoke all on public.podcast_community_circle_oral_histories from anon,authenticated;
grant select,insert,update,delete on public.podcast_community_circle_oral_histories to authenticated;
grant select on public.podcast_community_circle_oral_histories to anon;
create policy circle_oral_histories_read_authenticated on public.podcast_community_circle_oral_histories for select to authenticated using (
 (status='published' and exists(select 1 from public.podcast_community_circles c where c.id=podcast_community_circle_oral_histories.circle_id and
 ((visibility='public' and c.is_public=true) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=c.id and m.member_id=(select auth.uid())))))
 or author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy circle_oral_histories_read_public_anon on public.podcast_community_circle_oral_histories for select to anon using (
 status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public));
create policy circle_oral_histories_member_insert on public.podcast_community_circle_oral_histories for insert to authenticated with check (
 author_id=(select auth.uid()) and status in ('draft','pending') and consent_confirmed=true
 and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_circle_oral_histories.circle_id and m.member_id=(select auth.uid())));
create policy circle_oral_histories_author_or_leader_update on public.podcast_community_circle_oral_histories for update to authenticated
 using(author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id))
 with check((author_id=(select auth.uid()) and status in ('draft','pending','rejected') or private.crowspace_is_circle_moderator_or_owner(circle_id))
 and consent_confirmed=true and (media_path is null or media_path like circle_id::text||'/'||author_id::text||'/%'));
create policy circle_oral_histories_author_or_leader_delete on public.podcast_community_circle_oral_histories for delete to authenticated
 using(author_id=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
grant update(title,summary,transcript,media_path,duration_seconds,visibility,status,reviewed_by,reviewed_at,reviewer_note,updated_at) on public.podcast_community_circle_oral_histories to authenticated;
