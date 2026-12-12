create or replace function public.cr_creator_analytics()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 with owned_shows as (
  select p.id,p.title,p.category,p.artwork_url,p.status,p.total_plays,p.listener_count,p.published_at
  from public.podcasts p
  where p.creator_id=v_user or private.can_manage_podcast(p.id)
 ), show_metrics as (
  select s.*,
   (select count(*) from public.podcast_episodes e where e.podcast_id=s.id) episode_count,
   (select count(*) from public.podcast_episodes e where e.podcast_id=s.id and e.status='published' and e.is_published is true and e.is_active is true) published_episode_count,
   (select coalesce(sum(coalesce(e.total_plays,e.play_count,0)),0) from public.podcast_episodes e where e.podcast_id=s.id and e.status='published' and e.is_published is true and e.is_active is true) episode_play_sum,
   (select count(*) from public.podcast_subscriptions sub where sub.podcast_id=s.id and sub.status in('active','trialing')) active_supporters
  from owned_shows s
 ), top_episodes as (
  select e.id,e.podcast_id,e.title,e.season_number,e.episode_number,
   coalesce(e.total_plays,e.play_count,0) plays,e.published_at
  from public.podcast_episodes e join owned_shows s on s.id=e.podcast_id
  where e.status='published' and e.is_published is true and e.is_active is true
  order by coalesce(e.total_plays,e.play_count,0) desc,e.published_at desc nulls last limit 12
 )
 select jsonb_build_object(
  'generated_at',now(),
  'totals',jsonb_build_object(
   'shows',(select count(*) from show_metrics),
   'episodes',(select coalesce(sum(episode_count),0) from show_metrics),
   'published_episodes',(select coalesce(sum(published_episode_count),0) from show_metrics),
   'plays',(select coalesce(sum(total_plays),0) from show_metrics),
   'listeners',(select coalesce(sum(listener_count),0) from show_metrics),
   'active_supporters',(select coalesce(sum(active_supporters),0) from show_metrics)),
  'shows',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'title',title,'category',category,'artwork_url',artwork_url,'status',status,
   'total_plays',coalesce(total_plays,0),'listener_count',coalesce(listener_count,0),
   'episode_count',episode_count,'published_episode_count',published_episode_count,
   'episode_play_sum',episode_play_sum,'active_supporters',active_supporters,'published_at',published_at
  ) order by coalesce(total_plays,0) desc,title) from show_metrics),'[]'::jsonb),
  'top_episodes',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'podcast_id',podcast_id,'title',title,'season_number',season_number,
   'episode_number',episode_number,'plays',plays,'published_at',published_at
  ) order by plays desc) from top_episodes),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$$;
revoke all on function public.cr_creator_analytics() from public,anon;
grant execute on function public.cr_creator_analytics() to authenticated;
