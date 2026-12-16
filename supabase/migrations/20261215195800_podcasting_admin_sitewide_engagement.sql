create or replace function public.podcasting_admin_sitewide_engagement()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_result jsonb;
begin
  if v_user is null or not exists (
    select 1 from public.cr_admins a
    where a.user_id = v_user and a.is_active is true
      and lower(coalesce(a.role, '')) in ('admin', 'owner', 'super_admin')
  ) then
    raise exception 'Administrator access required';
  end if;

  with listen_counts as (
    select l.episode_id, count(*)::bigint as listens,
      count(*) filter (where l.is_completed)::bigint as completed_listens
    from public.cr_episode_listening_sessions l group by l.episode_id
  ),
  video_counts as (
    select v.episode_id, count(*)::bigint as video_views
    from public.podcast_video_views v group by v.episode_id
  ),
  episode_rows as (
    select e.id, e.title as episode_title, p.title as show_title,
      coalesce(l.listens, 0) as listens,
      coalesce(l.completed_listens, 0) as completed_listens,
      coalesce(v.video_views, 0) as video_views
    from public.podcast_episodes e
    join public.podcasts p on p.id = e.podcast_id
    left join listen_counts l on l.episode_id = e.id
    left join video_counts v on v.episode_id = e.id
    where p.status = 'published' and e.status = 'published'
      and e.is_published is true and e.is_active is true
  )
  select jsonb_build_object(
    'generated_at', now(),
    'page_views', (select count(*) from public.podcasting_page_view_events),
    'unique_visitors', (select count(distinct visitor_id) from public.podcasting_page_view_events),
    'listening_sessions', (select count(*) from public.cr_episode_listening_sessions),
    'completed_listens', (select count(*) from public.cr_episode_listening_sessions where is_completed is true),
    'video_views', (select count(*) from public.podcast_video_views),
    'page_tracking_since', (select min(created_at) from public.podcasting_page_view_events),
    'listen_tracking_since', (select min(started_at) from public.cr_episode_listening_sessions),
    'video_tracking_since', (select min(viewed_at) from public.podcast_video_views),
    'top_episodes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'episode_title', episode_title, 'show_title', show_title,
        'listens', listens, 'completed_listens', completed_listens, 'video_views', video_views
      ) order by listens desc, video_views desc, episode_title)
      from (select * from episode_rows order by listens desc, video_views desc, episode_title limit 20) ranked
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.podcasting_admin_sitewide_engagement() from public, anon;
grant execute on function public.podcasting_admin_sitewide_engagement() to authenticated;
