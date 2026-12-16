create or replace function public.cr_creator_analytics()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_result jsonb;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  with owned_shows as (
    select p.id,p.title,p.category,p.artwork_url,p.status,p.total_plays,p.listener_count,p.published_at,p.slug
    from public.podcasts p
    where p.creator_id=v_user or private.can_manage_podcast(p.id)
  ),
  show_metrics as (
    select s.*,
      (select count(*) from public.podcast_episodes e where e.podcast_id=s.id) as episode_count,
      (select count(*) from public.podcast_episodes e where e.podcast_id=s.id and e.status='published' and e.is_published is true and e.is_active is true) as published_episode_count,
      (select coalesce(sum(coalesce(e.total_plays,e.play_count,0)),0) from public.podcast_episodes e where e.podcast_id=s.id and e.status='published' and e.is_published is true and e.is_active is true) as episode_play_sum,
      (select count(*) from public.podcast_subscriptions sub where sub.podcast_id=s.id and sub.status in ('active','trialing')) as active_supporters,
      (select count(*) from public.cr_episode_listening_sessions l join public.podcast_episodes e on e.id=l.episode_id where e.podcast_id=s.id) as listening_sessions,
      (select count(*) from public.cr_episode_listening_sessions l join public.podcast_episodes e on e.id=l.episode_id where e.podcast_id=s.id and l.is_completed is true) as completed_listens,
      (select count(*) from public.podcast_video_views v join public.podcast_episodes e on e.id=v.episode_id where e.podcast_id=s.id) as video_views
    from owned_shows s
  ),
  episode_metrics as (
    select e.id,e.podcast_id,e.title,e.season_number,e.episode_number,
      coalesce(e.total_plays,e.play_count,0) as plays,e.published_at,
      count(distinct l.id)::bigint as listening_sessions,
      count(distinct l.id) filter (where l.is_completed is true)::bigint as completed_listens,
      count(distinct v.id)::bigint as video_views,
      round(avg(case when coalesce(l.duration_seconds,0)>0 then least(100.0,100.0*l.max_position_seconds/l.duration_seconds) end)::numeric,1) as avg_progress_percent
    from public.podcast_episodes e
    join owned_shows s on s.id=e.podcast_id
    left join public.cr_episode_listening_sessions l on l.episode_id=e.id
    left join public.podcast_video_views v on v.episode_id=e.id
    where e.status='published' and e.is_published is true and e.is_active is true
    group by e.id,e.podcast_id,e.title,e.season_number,e.episode_number,e.total_plays,e.play_count,e.published_at
  )
  select jsonb_build_object(
    'generated_at',now(),
    'totals',jsonb_build_object(
      'shows',(select count(*) from show_metrics),
      'episodes',(select coalesce(sum(episode_count),0) from show_metrics),
      'published_episodes',(select coalesce(sum(published_episode_count),0) from show_metrics),
      'plays',(select coalesce(sum(total_plays),0) from show_metrics),
      'listeners',(select coalesce(sum(listener_count),0) from show_metrics),
      'active_supporters',(select coalesce(sum(active_supporters),0) from show_metrics),
      'listening_sessions',(select coalesce(sum(listening_sessions),0) from show_metrics),
      'completed_listens',(select coalesce(sum(completed_listens),0) from show_metrics),
      'video_views',(select coalesce(sum(video_views),0) from show_metrics)
    ),
    'shows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'title',title,'category',category,'artwork_url',artwork_url,'status',status,
      'total_plays',coalesce(total_plays,0),'listener_count',coalesce(listener_count,0),
      'episode_count',episode_count,'published_episode_count',published_episode_count,
      'episode_play_sum',episode_play_sum,'active_supporters',active_supporters,
      'listening_sessions',listening_sessions,'completed_listens',completed_listens,
      'video_views',video_views,'published_at',published_at
    ) order by coalesce(total_plays,0) desc,title) from show_metrics),'[]'::jsonb),
    'top_episodes',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'podcast_id',podcast_id,'title',title,'season_number',season_number,
      'episode_number',episode_number,'plays',plays,'listening_sessions',listening_sessions,
      'completed_listens',completed_listens,'video_views',video_views,
      'avg_progress_percent',avg_progress_percent,'published_at',published_at
    ) order by listening_sessions desc,plays desc,title) from (select * from episode_metrics order by listening_sessions desc,plays desc,title limit 20) ranked),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.cr_creator_analytics() from public, anon;
grant execute on function public.cr_creator_analytics() to authenticated;