-- Split public and authenticated reads so anonymous policy never invokes private moderator helpers.
drop policy if exists story_series_read on public.podcast_community_story_series;
create policy story_series_read_public on public.podcast_community_story_series for select to anon using(
 status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=podcast_community_story_series.circle_id and c.is_public=true));
create policy story_series_read_authenticated on public.podcast_community_story_series for select to authenticated using(
 (status='published' and visibility='public' and exists(select 1 from public.podcast_community_circles c where c.id=podcast_community_story_series.circle_id and c.is_public=true))
 or exists(select 1 from public.podcast_community_circle_members m where m.circle_id=podcast_community_story_series.circle_id and m.member_id=(select auth.uid()))
 or created_by=(select auth.uid()) or private.crowspace_is_circle_moderator_or_owner(circle_id));
