-- Public, aggregate-only membership totals for the CrowRules Podcasting homepage.
-- This function exposes counts only; it never returns member identities or profile data.
create or replace function public.podcasting_public_network_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with podcast_members as (
    select
      u.id,
      u.created_at,
      lower(coalesce(u.raw_user_meta_data ->> 'signup_role', 'listener')) as signup_role
    from auth.users u
    where u.raw_user_meta_data ->> 'app' = 'podcasting'
      and u.deleted_at is null
      and u.banned_until is null
  ),
  member_counts as (
    select
      count(*)::bigint as active_members,
      count(*) filter (where signup_role = 'creator')::bigint as creators,
      count(*) filter (where signup_role = 'listener')::bigint as listeners,
      count(*) filter (
        where created_at >= now() - interval '7 days'
      )::bigint as new_members_week,
      count(*) filter (
        where created_at >= now() - interval '14 days'
          and created_at < now() - interval '7 days'
      )::bigint as new_members_previous_week
    from podcast_members
  ),
  guest_counts as (
    select count(*)::bigint as guests
    from public.guest_profiles gp
    where gp.is_public is true
  )
  select jsonb_build_object(
    'active_members', mc.active_members,
    'creators', mc.creators,
    'listeners', mc.listeners,
    'guests', gc.guests,
    'new_members_week', mc.new_members_week,
    'new_members_previous_week', mc.new_members_previous_week,
    'generated_at', now()
  )
  from member_counts mc
  cross join guest_counts gc;
$$;

revoke all on function public.podcasting_public_network_stats() from public;
grant execute on function public.podcasting_public_network_stats() to anon, authenticated;
