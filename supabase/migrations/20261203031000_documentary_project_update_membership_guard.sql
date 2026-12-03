drop policy if exists documentary_project_update on public.podcast_community_documentary_projects;
create policy documentary_project_update on public.podcast_community_documentary_projects for update to authenticated
using (created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id))
with check (
 (created_by=(select auth.uid()) and status in ('draft','review','archived')
  and exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_documentary_projects.circle_id and m.member_id=(select auth.uid())))
 or private.crowspace_is_circle_moderator_or_owner(circle_id)
);
