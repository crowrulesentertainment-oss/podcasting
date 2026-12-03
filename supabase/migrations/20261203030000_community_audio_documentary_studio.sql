-- Phase 5.43: secure group documentary projects and editable audio timelines.
create table if not exists public.podcast_community_documentary_projects (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 5 and 160),
 synopsis text not null default '' check(char_length(synopsis)<=2000),
 script text not null default '' check(char_length(script)<=50000),
 visibility text not null default 'members' check(visibility in ('public','members')),
 status text not null default 'draft' check(status in ('draft','review','published','archived')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz
);
create index if not exists community_documentary_projects_circle_idx on public.podcast_community_documentary_projects(circle_id,status,created_at desc);
create table if not exists public.podcast_community_documentary_segments (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.podcast_community_documentary_projects(id) on delete cascade,
 oral_history_id uuid references public.podcast_community_circle_oral_histories(id) on delete restrict,
 media_path text, track_type text not null default 'interview' check(track_type in ('interview','narration','music','sound_effect')),
 title text not null default '' check(char_length(title)<=160), position integer not null default 0 check(position>=0),
 trim_start_ms integer not null default 0 check(trim_start_ms>=0), trim_end_ms integer check(trim_end_ms is null or trim_end_ms>trim_start_ms),
 gain numeric(4,2) not null default 1 check(gain>=0 and gain<=2),
 transition_after_ms integer not null default 0 check(transition_after_ms between 0 and 10000), created_at timestamptz not null default now(),
 constraint documentary_segment_one_source check ((oral_history_id is not null)::int + (media_path is not null)::int = 1)
);
create index if not exists community_documentary_segments_project_order_idx on public.podcast_community_documentary_segments(project_id,position);
alter table public.podcast_community_documentary_projects enable row level security;
alter table public.podcast_community_documentary_segments enable row level security;
revoke all on public.podcast_community_documentary_projects from anon,authenticated;
revoke all on public.podcast_community_documentary_segments from anon,authenticated;
grant select on public.podcast_community_documentary_projects to anon,authenticated;
grant insert,update,delete on public.podcast_community_documentary_projects to authenticated;
grant select on public.podcast_community_documentary_segments to anon,authenticated;
grant insert,update,delete on public.podcast_community_documentary_segments to authenticated;
create policy documentary_project_public_read on public.podcast_community_documentary_projects for select to anon using (status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public=true));
create policy documentary_project_auth_read on public.podcast_community_documentary_projects for select to authenticated using ((status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=circle_id and c.is_public=true)) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_documentary_projects.circle_id and m.member_id=(select auth.uid())) or created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy documentary_project_insert on public.podcast_community_documentary_projects for insert to authenticated with check (created_by=(select auth.uid()) and status='draft' and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_documentary_projects.circle_id and m.member_id=(select auth.uid())));
create policy documentary_project_update on public.podcast_community_documentary_projects for update to authenticated using (created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id)) with check ((created_by=(select auth.uid()) and status in ('draft','review','archived')) or private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy documentary_project_delete on public.podcast_community_documentary_projects for delete to authenticated using (created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
create policy documentary_segments_read_anon on public.podcast_community_documentary_segments for select to anon using (exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id));
create policy documentary_segments_read_auth on public.podcast_community_documentary_segments for select to authenticated using (exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id));
create policy documentary_segments_insert on public.podcast_community_documentary_segments for insert to authenticated with check (
 exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id and p.status in ('draft','review') and (p.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(p.circle_id)))
 and ((oral_history_id is not null and exists(select 1 from public.podcast_community_circle_oral_histories h join public.podcast_community_documentary_projects p on p.id=project_id where h.id=oral_history_id and h.circle_id=p.circle_id and h.status='published'))
 or (media_path is not null and exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id and media_path like p.circle_id::text||'/'||(select auth.uid())::text||'/%'))));
create policy documentary_segments_update on public.podcast_community_documentary_segments for update to authenticated using (exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id and (p.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(p.circle_id)))) with check (
 exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id and p.status in ('draft','review') and (p.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(p.circle_id)))
 and ((oral_history_id is not null and exists(select 1 from public.podcast_community_circle_oral_histories h join public.podcast_community_documentary_projects p on p.id=project_id where h.id=oral_history_id and h.circle_id=p.circle_id and h.status='published'))
 or (media_path is not null and exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id and media_path like p.circle_id::text||'/'||(select auth.uid())::text||'/%'))));
create policy documentary_segments_delete on public.podcast_community_documentary_segments for delete to authenticated using (exists(select 1 from public.podcast_community_documentary_projects p where p.id=project_id and (p.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(p.circle_id))));
create policy documentary_audio_read on storage.objects for select to anon,authenticated using (bucket_id='podcast-oral-histories' and exists(select 1 from public.podcast_community_documentary_segments s join public.podcast_community_documentary_projects p on p.id=s.project_id join public.podcast_community_circles c on c.id=p.circle_id where s.media_path=name and ((p.status='published' and p.visibility='public' and c.is_public=true) or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=p.circle_id and m.member_id=(select auth.uid())) or p.created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(p.circle_id))));
