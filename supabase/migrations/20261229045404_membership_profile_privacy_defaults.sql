begin;

alter table public.creator_profiles
  alter column is_discoverable set default false;

update public.creator_profiles cp
   set is_discoverable = false,
       updated_at = now()
  from public.members m
 where cp.member_id = m.id
   and lower(coalesce(m.role, '')) not in ('creator', 'host')
   and cp.is_discoverable is distinct from false;

alter table public.podcast_member_profiles
  alter column is_public set default false,
  alter column network_public set default false,
  alter column activity_public set default false,
  alter column followers_public set default false,
  alter column following_public set default false;

update public.podcast_member_profiles p
   set is_public = coalesce(li.is_public, false),
       network_public = false,
       activity_public = false,
       followers_public = false,
       following_public = false,
       updated_at = now()
  from public.members m
  left join public.podcast_listener_identity li on li.user_id = m.user_id
 where p.user_id = m.user_id
   and lower(coalesce(m.role, '')) not in ('creator', 'host');

create or replace view public.crowrules_public_profiles as
select
  m.id,
  m.user_id,
  coalesce(nullif(btrim(li.username), ''), m.username) as username,
  coalesce(nullif(btrim(li.display_name), ''), m.display_name) as display_name,
  m.first_name,
  m.last_name,
  m.role,
  coalesce(li.bio, m.bio) as bio,
  coalesce(li.avatar_url, m.avatar_url) as avatar_url,
  m.membership_type,
  m.created_at
from public.members m
join public.podcast_listener_identity li on li.user_id = m.user_id
where m.status = 'Active'
  and nullif(btrim(coalesce(li.username, m.username)), '') is not null
  and li.is_public is true;

create or replace view public.podcast_public_member_profiles as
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

commit;
