begin;

-- The creator directory exposes only opted-in, active creator/host profiles.
-- Make the public views security-invoker and enforce the same constraints
-- through base-table RLS rather than bypassing RLS as the view owner.
drop policy if exists creator_profiles_select_public_discoverable on public.creator_profiles;
create policy creator_profiles_select_public_discoverable
on public.creator_profiles for select to anon
using (is_discoverable is true);

drop policy if exists members_select_public_podcast_creators on public.members;
create policy members_select_public_podcast_creators
on public.members for select to anon, authenticated
using (status='Active' and lower(coalesce(role,'')) in ('creator','host'));

-- Column-level grants let the views read only fields intentionally included
-- in public creator cards. No email, suspension, activity, or admin columns.
grant select (user_id, status, role) on public.members to anon;
grant select (
  user_id, display_name, username, headline, bio, avatar_url, location,
  portfolio_url, availability, is_discoverable, skills, interests, creator_id, created_at
) on public.creator_profiles to anon;

create or replace view public.podcast_public_creator_profiles
with (security_invoker=true)
as
select
  cp.display_name,
  cp.username,
  cp.headline,
  cp.bio,
  cp.avatar_url,
  cp.location,
  cp.portfolio_url,
  cp.availability,
  cp.is_discoverable,
  cp.skills,
  cp.interests,
  cp.creator_id,
  (auth.uid() = cp.user_id) as is_owner
from public.creator_profiles cp
join public.members m on m.user_id = cp.user_id
where cp.user_id is not null
  and m.status = 'Active'
  and lower(coalesce(m.role, '')) in ('creator', 'host')
  and (cp.is_discoverable is true or cp.user_id = auth.uid());

create or replace view public.podcast_public_member_profiles
with (security_invoker=true)
as
select
  cp.user_id,
  cp.display_name,
  cp.username,
  cp.headline,
  cp.bio,
  cp.avatar_url,
  cp.skills,
  cp.interests,
  cp.created_at
from public.creator_profiles cp
join public.members m on m.user_id = cp.user_id
where cp.is_discoverable is true
  and cp.user_id is not null
  and m.status = 'Active'
  and lower(coalesce(m.role, '')) in ('creator', 'host');

grant select on public.podcast_public_creator_profiles to anon, authenticated;
grant select on public.podcast_public_member_profiles to anon, authenticated;

commit;
