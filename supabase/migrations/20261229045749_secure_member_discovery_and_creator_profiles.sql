begin;

create or replace view public.podcast_public_creator_profiles as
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

revoke all on table public.podcast_public_creator_profiles from public;
grant select on table public.podcast_public_creator_profiles to anon, authenticated;

revoke all on table public.creator_profiles from public, anon;
grant select on table public.creator_profiles to authenticated;
revoke insert, update, delete on table public.creator_profiles from authenticated;
grant update (
  display_name,
  username,
  headline,
  bio,
  avatar_url,
  location,
  portfolio_url,
  availability,
  is_discoverable,
  skills,
  interests,
  updated_at
) on table public.creator_profiles to authenticated;

revoke insert, update, delete on table public.podcast_member_profiles from public, anon, authenticated;
grant insert (
  user_id,
  display_name,
  username,
  bio,
  avatar_url,
  is_public,
  activity_public,
  network_public,
  followers_public,
  following_public,
  tagline,
  location,
  website_url,
  cover_url,
  mood,
  interests,
  favorite_music,
  favorite_movies,
  favorite_games,
  profile_theme,
  social_links,
  branch_affiliations,
  creator_portfolio,
  community_achievements_public
) on table public.podcast_member_profiles to authenticated;
grant update (
  display_name,
  username,
  bio,
  avatar_url,
  is_public,
  activity_public,
  network_public,
  followers_public,
  following_public,
  tagline,
  location,
  website_url,
  cover_url,
  mood,
  interests,
  favorite_music,
  favorite_movies,
  favorite_games,
  profile_theme,
  social_links,
  branch_affiliations,
  creator_portfolio,
  community_achievements_public,
  updated_at
) on table public.podcast_member_profiles to authenticated;

create or replace function public.podcast_direct_message_directory(p_search text default ''::text)
returns table(
  user_id uuid,
  display_name text,
  username text,
  role text,
  avatar_url text,
  bio text
)
language sql
stable
security definer
set search_path to ''
as $function$
  with search_term as (
    select left(btrim(coalesce(p_search, '')), 80) as value
  )
  select
    m.user_id,
    coalesce(
      nullif(btrim(li.display_name), ''),
      nullif(btrim(cp.display_name), ''),
      nullif(btrim(m.display_name), ''),
      nullif(btrim(m.username), ''),
      nullif(btrim(concat_ws(' ', m.first_name, m.last_name)), ''),
      'CrowRules Member'
    )::text as display_name,
    coalesce(nullif(btrim(li.username), ''), nullif(btrim(cp.username), ''), m.username)::text as username,
    coalesce(m.role, 'Member')::text as role,
    coalesce(li.avatar_url, cp.avatar_url, m.avatar_url)::text as avatar_url,
    coalesce(li.bio, cp.bio, m.bio)::text as bio
  from public.members m
  left join public.podcast_listener_identity li on li.user_id = m.user_id
  left join public.creator_profiles cp on cp.user_id = m.user_id
  cross join search_term s
  where auth.uid() is not null
    and m.user_id is not null
    and m.user_id <> auth.uid()
    and lower(coalesce(m.status, 'active')) not in ('suspended', 'banned', 'disabled')
    and (
      exists (
        select 1 from public.podcast_member_profiles p
        where p.user_id = m.user_id and p.is_public is true
      )
      or exists (
        select 1 from public.podcast_listener_identity li2
        where li2.user_id = m.user_id and li2.is_public is true
      )
      or exists (
        select 1
        from public.creator_profiles cp2
        join public.members cm on cm.user_id = cp2.user_id
        where cp2.user_id = m.user_id
          and cp2.is_discoverable is true
          and cm.status = 'Active'
          and lower(coalesce(cm.role, '')) in ('creator', 'host')
      )
      or exists (
        select 1
        from public.podcast_direct_conversations d
        where (d.participant_low = auth.uid() and d.participant_high = m.user_id)
           or (d.participant_high = auth.uid() and d.participant_low = m.user_id)
      )
    )
    and (
      s.value = ''
      or coalesce(m.display_name, '') ilike '%' || s.value || '%'
      or coalesce(m.username, '') ilike '%' || s.value || '%'
      or coalesce(m.first_name, '') ilike '%' || s.value || '%'
      or coalesce(m.last_name, '') ilike '%' || s.value || '%'
      or coalesce(li.display_name, '') ilike '%' || s.value || '%'
      or coalesce(cp.display_name, '') ilike '%' || s.value || '%'
    )
  order by m.last_active_at desc nulls last, m.created_at desc
  limit 100;
$function$;

revoke all on function public.podcast_direct_message_directory(text) from public, anon;
grant execute on function public.podcast_direct_message_directory(text) to authenticated;

commit;
