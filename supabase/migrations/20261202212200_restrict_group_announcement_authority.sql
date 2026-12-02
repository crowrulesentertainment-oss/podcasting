-- Only group owners/moderators and platform admins may publish group announcements.
drop policy if exists "Only moderators can publish group announcements" on public.podcast_community_circle_posts;
create policy "Only moderators can publish group announcements"
on public.podcast_community_circle_posts
as restrictive
for insert to authenticated
with check (
  post_type <> 'announcement'
  or private.crowspace_is_circle_moderator_or_owner(circle_id)
  or private.crowrules_is_admin_impl()
);
