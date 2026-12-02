-- Phase 5.14: allow members to edit and delete only their own community posts/comments.
-- Public SELECT policy remains required for PostgREST UPDATE visibility.
create policy "Members can edit their own community content"
on public.cr_podcast_activity_v5
for update
to authenticated
using (
  (select auth.uid()) = user_id
  and activity_type in ('community_post','community_comment')
)
with check (
  (select auth.uid()) = user_id
  and activity_type in ('community_post','community_comment')
);

create policy "Members can delete their own community content"
on public.cr_podcast_activity_v5
for delete
to authenticated
using (
  (select auth.uid()) = user_id
  and activity_type in ('community_post','community_comment')
);
