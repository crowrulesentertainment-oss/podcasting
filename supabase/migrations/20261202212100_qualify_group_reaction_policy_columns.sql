-- Qualify outer reaction columns to avoid inner-query name resolution ambiguity.
drop policy if exists "Circle members add their own post reactions" on public.podcast_community_circle_post_reactions;
create policy "Circle members add their own post reactions"
on public.podcast_community_circle_post_reactions for insert to authenticated
with check (
  user_id = (select auth.uid())
  and private.crowspace_is_circle_member(circle_id)
  and exists (
    select 1 from public.podcast_community_circle_posts p
    where p.id = public.podcast_community_circle_post_reactions.post_id
      and p.circle_id = public.podcast_community_circle_post_reactions.circle_id
      and p.deleted_at is null
  )
);
