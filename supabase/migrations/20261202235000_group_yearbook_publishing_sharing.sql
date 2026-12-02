-- Phase 5.37: interactive yearbook publishing, visibility, covers and member submissions
alter table public.podcast_community_circle_yearbooks
 add column if not exists visibility text not null default 'members' check (visibility in ('public','members','private')),
 add column if not exists cover_path text,
 add column if not exists layout_style text not null default 'editorial' check (layout_style in ('editorial','scrapbook','minimal')),
 add column if not exists share_token uuid not null default gen_random_uuid();
create unique index if not exists circle_yearbooks_share_token_idx on public.podcast_community_circle_yearbooks(share_token);
alter table public.podcast_community_circle_yearbooks add constraint circle_yearbook_cover_path_shape check(cover_path is null or cover_path like circle_id::text||'/'||created_by::text||'/%');
drop policy if exists circle_yearbooks_read_published_or_leader on public.podcast_community_circle_yearbooks;
drop policy if exists circle_yearbooks_public_anon on public.podcast_community_circle_yearbooks;
create policy circle_yearbooks_read_visibility on public.podcast_community_circle_yearbooks for select to authenticated using (
 private.crowspace_is_circle_moderator_or_owner(circle_id)
 or (status='published' and (
   (visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public))
   or (visibility='members' and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=circle_id and m.member_id=(select auth.uid())))
 ))
);
create policy circle_yearbooks_anon_public on public.podcast_community_circle_yearbooks for select to anon using (
 status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public)
);
grant update(visibility,cover_path,layout_style) on public.podcast_community_circle_yearbooks to authenticated;
create table if not exists public.podcast_community_circle_yearbook_submissions (
 id uuid primary key default gen_random_uuid(), yearbook_id uuid not null references public.podcast_community_circle_yearbooks(id) on delete cascade,
 memory_id uuid not null references public.podcast_community_circle_memories(id) on delete cascade,
 submitted_by uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 reviewer_id uuid references auth.users(id) on delete set null,
 reviewer_note text not null default '' check(char_length(reviewer_note)<=500),
 submitted_at timestamptz not null default now(), reviewed_at timestamptz, unique(yearbook_id,memory_id)
);
create index if not exists circle_yearbook_submissions_review_idx on public.podcast_community_circle_yearbook_submissions(yearbook_id,status,submitted_at);
alter table public.podcast_community_circle_yearbook_submissions enable row level security;
revoke all on public.podcast_community_circle_yearbook_submissions from anon,authenticated;
grant select,insert,delete on public.podcast_community_circle_yearbook_submissions to authenticated;
grant update(status,reviewer_id,reviewer_note,reviewed_at) on public.podcast_community_circle_yearbook_submissions to authenticated;
create policy circle_yearbook_submission_member_read on public.podcast_community_circle_yearbook_submissions for select to authenticated using (
 submitted_by=(select auth.uid()) or exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id))
);
create policy circle_yearbook_submission_member_insert on public.podcast_community_circle_yearbook_submissions for insert to authenticated with check (
 submitted_by=(select auth.uid()) and status='pending' and reviewer_id is null and reviewed_at is null
 and exists(select 1 from public.podcast_community_circle_yearbooks y join public.podcast_community_circle_memories m on m.id=memory_id
   join public.podcast_community_circle_members cm on cm.circle_id=y.circle_id and cm.member_id=(select auth.uid())
   where y.id=yearbook_id and y.status='draft' and y.circle_id=m.circle_id and m.author_id=(select auth.uid()))
);
create policy circle_yearbook_submission_member_delete on public.podcast_community_circle_yearbook_submissions for delete to authenticated using(submitted_by=(select auth.uid()) and status='pending');
create policy circle_yearbook_submission_leader_update on public.podcast_community_circle_yearbook_submissions for update to authenticated
 using(exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id)))
 with check(exists(select 1 from public.podcast_community_circle_yearbooks y where y.id=yearbook_id and private.crowspace_is_circle_moderator_or_owner(y.circle_id)));
