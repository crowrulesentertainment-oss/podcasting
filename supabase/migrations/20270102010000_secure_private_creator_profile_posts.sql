-- Keep creator updates private whenever the creator disables public discoverability.
-- Owners retain access to their own posts while signed out visitors only see
-- posts belonging to active, discoverable creator profiles.
begin;

drop policy if exists creator_posts_public_read on public.creator_profile_posts;

create policy creator_posts_public_read
on public.creator_profile_posts
for select
to anon, authenticated
using (
  author_user_id = (select auth.uid())
  or exists (
    select 1
    from public.creator_profiles cp
    join public.members m on m.user_id = cp.user_id
    where cp.creator_id = creator_profile_posts.creator_id
      and cp.is_discoverable is true
      and m.status = 'Active'
      and lower(coalesce(m.role, '')) in ('creator', 'host')
  )
);

commit;
