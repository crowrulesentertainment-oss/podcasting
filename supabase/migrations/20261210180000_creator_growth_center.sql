create or replace function public.cr_creator_growth_center()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_result jsonb;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 with owned_shows as (
  select p.id,p.title,p.category,p.status,p.total_plays
  from public.podcasts p
  where p.creator_id=v_user or private.can_manage_podcast(p.id)
 ), show_events as (
  select e.content_id podcast_id,
   count(*) filter(where e.event_name='discovery_impression') impressions,
   count(*) filter(where e.event_name='show_view') show_views,
   count(*) filter(where e.event_name='recommendation_click') recommendation_clicks
  from public.analytics_events e join owned_shows s on s.id=e.content_id
  where e.created_at>=now()-interval '30 days'
   and e.event_name in('discovery_impression','show_view','recommendation_click')
   and e.content_type in('podcast','podcast_show')
  group by e.content_id
 ), show_publish as (
  select e.podcast_id,
   count(*) filter(where e.status='published' and e.is_published is true and e.is_active is true) published_episodes,
   max(e.published_at) filter(where e.status='published' and e.is_published is true and e.is_active is true) last_published_at
  from public.podcast_episodes e join owned_shows s on s.id=e.podcast_id group by e.podcast_id
 ), daily as (
  select d.day::date day,
   count(*) filter(where a.event_name='discovery_impression') impressions,
   count(*) filter(where a.event_name='show_view') show_views,
   count(*) filter(where a.event_name='recommendation_click') recommendation_clicks
  from generate_series(current_date-29,current_date,interval '1 day') d(day)
  left join public.analytics_events a on a.content_id in(select id from owned_shows)
   and a.created_at>=d.day and a.created_at<d.day+interval '1 day'
   and a.event_name in('discovery_impression','show_view','recommendation_click')
   and a.content_type in('podcast','podcast_show')
  group by d.day
 ), portfolio as (
  select s.id,s.title,s.category,s.status,coalesce(s.total_plays,0) total_plays,
   coalesce(ev.impressions,0) impressions,coalesce(ev.show_views,0) show_views,
   coalesce(ev.recommendation_clicks,0) recommendation_clicks,
   coalesce(pub.published_episodes,0) published_episodes,pub.last_published_at
  from owned_shows s left join show_events ev on ev.podcast_id=s.id
  left join show_publish pub on pub.podcast_id=s.id
 )
 select jsonb_build_object(
  'generated_at',now(),'window_days',30,
  'totals',jsonb_build_object(
   'shows',(select count(*) from portfolio),
   'impressions',(select coalesce(sum(impressions),0) from portfolio),
   'show_views',(select coalesce(sum(show_views),0) from portfolio),
   'recommendation_clicks',(select coalesce(sum(recommendation_clicks),0) from portfolio),
   'published_episodes',(select coalesce(sum(published_episodes),0) from portfolio),
   'plays_all_time',(select coalesce(sum(total_plays),0) from portfolio)),
  'shows',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'title',title,'category',category,'status',status,'total_plays',total_plays,
   'impressions',impressions,'show_views',show_views,'recommendation_clicks',recommendation_clicks,
   'published_episodes',published_episodes,'last_published_at',last_published_at,
   'view_rate',case when impressions>0 then round(show_views::numeric*100/impressions,1) else null end
  ) order by impressions desc,title) from portfolio),'[]'::jsonb),
  'daily',coalesce((select jsonb_agg(jsonb_build_object(
   'day',day,'impressions',impressions,'show_views',show_views,'recommendation_clicks',recommendation_clicks
  ) order by day) from daily),'[]'::jsonb)
 ) into v_result;
 return v_result;
end; $$;
revoke all on function public.cr_creator_growth_center() from public,anon;
grant execute on function public.cr_creator_growth_center() to authenticated;