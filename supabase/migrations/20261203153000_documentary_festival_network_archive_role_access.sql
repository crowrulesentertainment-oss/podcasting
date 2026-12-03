-- Allow technical directors and stage managers to view recordings for archive coordination.
drop policy if exists "documentary_festival_recordings_auth_read" on public.podcast_documentary_festival_recordings;
create policy "documentary_festival_recordings_auth_read" on public.podcast_documentary_festival_recordings for select to authenticated using(
 (status='published' and exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.status in ('published','archived')))
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff st where st.festival_id=festival_id and st.user_id=(select auth.uid()) and st.role in ('director','technical_director','producer','stage_manager'))
);