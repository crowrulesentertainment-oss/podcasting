create table if not exists public.cr_episode_listening_sessions (
 id uuid primary key default gen_random_uuid(),
 episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
 podcast_id uuid not null references public.podcasts(id) on delete cascade,
 session_id uuid not null,user_id uuid null references auth.users(id) on delete set null,
 max_position_seconds integer not null default 0 check(max_position_seconds>=0),
 duration_seconds integer null check(duration_seconds is null or duration_seconds>0),
 is_completed boolean not null default false,started_at timestamptz not null default now(),
 last_event_at timestamptz not null default now(),completed_at timestamptz null,
 constraint cr_episode_listening_sessions_unique unique(episode_id,session_id)
);
create index if not exists cr_episode_listening_sessions_show_started_idx on public.cr_episode_listening_sessions(podcast_id,started_at desc);
create index if not exists cr_episode_listening_sessions_episode_idx on public.cr_episode_listening_sessions(episode_id,last_event_at desc);
alter table public.cr_episode_listening_sessions enable row level security;
revoke all on public.cr_episode_listening_sessions from anon,authenticated,public;

create or replace function public.cr_record_episode_listening(p_episode_id uuid,p_session_id uuid,p_event_type text,p_position_seconds integer default 0,p_duration_seconds integer default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_episode record; v_position integer; v_duration integer; v_completed boolean; v_user uuid:=auth.uid();
begin
 if p_episode_id is null or p_session_id is null then raise exception 'Episode and listening session are required'; end if;
 if p_event_type not in('start','progress','pause','ended') then raise exception 'Unsupported listening event'; end if;
 select e.id,e.podcast_id,e.duration_seconds into v_episode from public.podcast_episodes e
 join public.podcasts p on p.id=e.podcast_id
 where e.id=p_episode_id and e.status='published' and e.is_published is true and e.is_active is true and p.status='published';
 if not found then raise exception 'Published episode not found'; end if;
 v_duration:=case when coalesce(p_duration_seconds,v_episode.duration_seconds,0)>0 then least(86400,coalesce(p_duration_seconds,v_episode.duration_seconds)) else null end;
 v_position:=greatest(0,least(86400,coalesce(p_position_seconds,0)));
 if v_duration is not null then v_position:=least(v_position,v_duration); end if;
 v_completed:=p_event_type='ended' or (v_duration is not null and v_position>=ceil(v_duration*0.90));
 insert into public.cr_episode_listening_sessions(episode_id,podcast_id,session_id,user_id,max_position_seconds,duration_seconds,is_completed,completed_at,last_event_at)
 values(v_episode.id,v_episode.podcast_id,p_session_id,v_user,v_position,v_duration,v_completed,case when v_completed then now() else null end,now())
 on conflict(episode_id,session_id) do update set
 user_id=coalesce(excluded.user_id,public.cr_episode_listening_sessions.user_id),
 max_position_seconds=greatest(public.cr_episode_listening_sessions.max_position_seconds,excluded.max_position_seconds),
 duration_seconds=coalesce(excluded.duration_seconds,public.cr_episode_listening_sessions.duration_seconds),
 is_completed=public.cr_episode_listening_sessions.is_completed or excluded.is_completed,
 completed_at=coalesce(public.cr_episode_listening_sessions.completed_at,excluded.completed_at),last_event_at=now();
 return jsonb_build_object('ok',true,'completed',v_completed);
end; $$;
revoke all on function public.cr_record_episode_listening(uuid,uuid,text,integer,integer) from public;
grant execute on function public.cr_record_episode_listening(uuid,uuid,text,integer,integer) to anon,authenticated;

create or replace function public.cr_creator_growth_center()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 with owned_shows as(
  select p.id,p.title,p.category,p.status,p.total_plays from public.podcasts p
  where p.creator_id=v_user or private.can_manage_podcast(p.id)
 ), show_events as(
  select e.content_id podcast_id,count(*) filter(where e.event_name='discovery_impression') impressions,
   count(*) filter(where e.event_name='show_view') show_views,
   count(*) filter(where e.event_name='recommendation_click') recommendation_clicks
  from public.analytics_events e join owned_shows s on s.id=e.content_id
  where e.created_at>=now()-interval '30 days' and e.event_name in('discovery_impression','show_view','recommendation_click')
   and e.content_type in('podcast','podcast_show') group by e.content_id
 ), show_publish as(
  select e.podcast_id,count(*) filter(where e.status='published' and e.is_published is true and e.is_active is true) published_episodes,
   max(e.published_at) filter(where e.status='published' and e.is_published is true and e.is_active is true) last_published_at
  from public.podcast_episodes e join owned_shows s on s.id=e.podcast_id group by e.podcast_id
 ), listen_show as(
  select l.podcast_id,count(*) sessions,count(*) filter(where l.is_completed) completions,
   count(distinct l.session_id) listeners,
   round(avg(case when l.duration_seconds>0 then least(100,l.max_position_seconds::numeric*100/l.duration_seconds) end),1) avg_completion_percent
  from public.cr_episode_listening_sessions l join owned_shows s on s.id=l.podcast_id
  where l.started_at>=now()-interval '30 days' group by l.podcast_id
 ), daily as(
  select d.day::date as report_day,count(*) filter(where a.event_name='discovery_impression') impressions,
   count(*) filter(where a.event_name='show_view') show_views,count(*) filter(where a.event_name='recommendation_click') recommendation_clicks
  from generate_series(current_date-29,current_date,interval '1 day') d(day)
  left join public.analytics_events a on a.content_id in(select id from owned_shows)
   and a.created_at>=d.day and a.created_at<d.day+interval '1 day'
   and a.event_name in('discovery_impression','show_view','recommendation_click') and a.content_type in('podcast','podcast_show')
  group by d.day
 ), portfolio as(
  select s.id,s.title,s.category,s.status,coalesce(s.total_plays,0) total_plays,
   coalesce(ev.impressions,0) impressions,coalesce(ev.show_views,0) show_views,coalesce(ev.recommendation_clicks,0) recommendation_clicks,
   coalesce(pub.published_episodes,0) published_episodes,pub.last_published_at,
   coalesce(ls.sessions,0) listening_sessions,coalesce(ls.completions,0) completions,
   coalesce(ls.listeners,0) listeners,ls.avg_completion_percent
  from owned_shows s left join show_events ev on ev.podcast_id=s.id left join show_publish pub on pub.podcast_id=s.id left join listen_show ls on ls.podcast_id=s.id
 ), episode_listen as(
  select l.episode_id,count(*) listening_sessions,count(*) filter(where l.is_completed) completions,
   round(avg(case when l.duration_seconds>0 then least(100,l.max_position_seconds::numeric*100/l.duration_seconds) end),1) avg_completion_percent
  from public.cr_episode_listening_sessions l join owned_shows s on s.id=l.podcast_id
  where l.started_at>=now()-interval '30 days' group by l.episode_id
 )
 select jsonb_build_object('generated_at',now(),'window_days',30,
  'totals',jsonb_build_object('shows',(select count(*) from portfolio),
   'impressions',(select coalesce(sum(impressions),0) from portfolio),
   'show_views',(select coalesce(sum(show_views),0) from portfolio),
   'recommendation_clicks',(select coalesce(sum(recommendation_clicks),0) from portfolio),
   'published_episodes',(select coalesce(sum(published_episodes),0) from portfolio),
   'plays_all_time',(select coalesce(sum(total_plays),0) from portfolio),
   'listening_sessions',(select coalesce(sum(listening_sessions),0) from portfolio),
   'completed_listens',(select coalesce(sum(completions),0) from portfolio),
   'listeners',(select coalesce(sum(listeners),0) from portfolio),
   'completion_rate',(select case when sum(listening_sessions)>0 then round(sum(completions)::numeric*100/sum(listening_sessions),1) else null end from portfolio),
   'avg_completion_percent',(select round(avg(avg_completion_percent),1) from portfolio where avg_completion_percent is not null)),
  'shows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'category',category,'status',status,'total_plays',total_plays,
   'impressions',impressions,'show_views',show_views,'recommendation_clicks',recommendation_clicks,'published_episodes',published_episodes,
   'last_published_at',last_published_at,'listening_sessions',listening_sessions,'completions',completions,'listeners',listeners,
   'completion_rate',case when listening_sessions>0 then round(completions::numeric*100/listening_sessions,1) else null end,
   'avg_completion_percent',avg_completion_percent,'view_rate',case when impressions>0 then round(show_views::numeric*100/impressions,1) else null end)
   order by impressions desc,title) from portfolio),'[]'::jsonb),
  'episodes',coalesce((select jsonb_agg(jsonb_build_object('id',ep.id,'podcast_id',ep.podcast_id,'title',ep.title,'duration_seconds',ep.duration_seconds,
   'listening_sessions',coalesce(el.listening_sessions,0),'completions',coalesce(el.completions,0),
   'completion_rate',case when coalesce(el.listening_sessions,0)>0 then round(el.completions::numeric*100/el.listening_sessions,1) else null end,
   'avg_completion_percent',el.avg_completion_percent)
   order by coalesce(el.listening_sessions,0) desc,ep.title)
   from (select e.* from public.podcast_episodes e join owned_shows s on s.id=e.podcast_id
    where e.status='published' and e.is_published is true and e.is_active is true order by e.published_at desc nulls last limit 20) ep
   left join episode_listen el on el.episode_id=ep.id),'[]'::jsonb),
  'daily',coalesce((select jsonb_agg(jsonb_build_object('day',report_day,'impressions',impressions,'show_views',show_views,'recommendation_clicks',recommendation_clicks) order by report_day) from daily),'[]'::jsonb)
 ) into v_result;
 return v_result;
end; $$;
revoke all on function public.cr_creator_growth_center() from public,anon;
grant execute on function public.cr_creator_growth_center() to authenticated;