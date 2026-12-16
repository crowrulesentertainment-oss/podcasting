-- Sitewide listening and completed-upload location analytics.
-- Stores coarse city/region/country only; no raw IP address or exact coordinates.
create table if not exists private.podcasting_engagement_location_events (
  event_type text not null check (event_type in ('listen','upload')),
  source_type text not null,
  source_id uuid not null,
  occurred_at timestamptz not null,
  city text,
  region text,
  country_code text,
  recorded_at timestamptz not null default now(),
  primary key (event_type,source_type,source_id)
);
revoke all on private.podcasting_engagement_location_events from public,anon,authenticated;

create or replace function private.record_podcasting_engagement_location(
 p_event_type text,p_source_type text,p_source_id uuid,p_user_id uuid,p_session_id uuid,p_occurred_at timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare v_city text; v_region text; v_country text;
begin
 if p_event_type not in ('listen','upload') or p_source_id is null then return; end if;
 if p_session_id is not null then
  select nullif(btrim(s.city),''),nullif(btrim(s.region),''),
   case when upper(coalesce(s.country_code,'')) ~ '^[A-Z]{2}$' then upper(s.country_code) else null end
  into v_city,v_region,v_country
  from private.podcasting_live_presence_sessions s
  where s.session_id=p_session_id
   and s.last_seen_at between coalesce(p_occurred_at,now())-interval '30 minutes'
                           and coalesce(p_occurred_at,now())+interval '5 minutes'
  order by s.last_seen_at desc limit 1;
 elsif p_user_id is not null then
  select nullif(btrim(s.city),''),nullif(btrim(s.region),''),
   case when upper(coalesce(s.country_code,'')) ~ '^[A-Z]{2}$' then upper(s.country_code) else null end
  into v_city,v_region,v_country
  from private.podcasting_live_presence_sessions s
  where s.user_id=p_user_id
   and s.last_seen_at between coalesce(p_occurred_at,now())-interval '30 minutes'
                           and coalesce(p_occurred_at,now())+interval '5 minutes'
  order by abs(extract(epoch from (s.last_seen_at-coalesce(p_occurred_at,now())))) limit 1;
 end if;
 if v_city is null and v_region is null and v_country is null then return; end if;
 insert into private.podcasting_engagement_location_events(event_type,source_type,source_id,occurred_at,city,region,country_code)
 values(p_event_type,p_source_type,p_source_id,coalesce(p_occurred_at,now()),v_city,v_region,v_country)
 on conflict(event_type,source_type,source_id) do update set
  city=coalesce(excluded.city,private.podcasting_engagement_location_events.city),
  region=coalesce(excluded.region,private.podcasting_engagement_location_events.region),
  country_code=coalesce(excluded.country_code,private.podcasting_engagement_location_events.country_code);
end; $$;

create or replace function private.capture_podcasting_engagement_location()
returns trigger language plpgsql security definer set search_path='' as $$
declare d jsonb:=to_jsonb(new); st text; sid uuid; uid uuid; sess uuid; at_time timestamptz; kind text;
begin
 sid:=(d->>'id')::uuid; st:=lower(coalesce(d->>'status',''));
 at_time:=coalesce(nullif(d->>'completed_at','')::timestamptz,nullif(d->>'started_at','')::timestamptz,nullif(d->>'created_at','')::timestamptz,now());
 if tg_table_name='cr_episode_listening_sessions' then
  kind:='listen'; sess:=nullif(d->>'session_id','')::uuid; uid:=nullif(d->>'user_id','')::uuid;
 elsif tg_table_name='podcast_episode_uploads' then
  if st not in ('uploaded','completed','complete','success') then return new; end if;
  kind:='upload'; uid:=nullif(d->>'uploaded_by','')::uuid;
 elsif tg_table_name='podcast_media_uploads' then
  if st not in ('uploaded','completed','complete','success') then return new; end if;
  kind:='upload'; uid:=nullif(d->>'user_id','')::uuid;
 elsif tg_table_name='youtube_upload_history' then
  if st<>'completed' then return new; end if;
  kind:='upload'; uid:=nullif(d->>'user_id','')::uuid;
 else return new;
 end if;
 perform private.record_podcasting_engagement_location(kind,tg_table_name,sid,uid,sess,at_time);
 return new;
end; $$;

drop trigger if exists cr_capture_listen_location on public.cr_episode_listening_sessions;
create trigger cr_capture_listen_location after insert or update of session_id,started_at,is_completed
on public.cr_episode_listening_sessions for each row execute function private.capture_podcasting_engagement_location();
drop trigger if exists cr_capture_episode_upload_location on public.podcast_episode_uploads;
create trigger cr_capture_episode_upload_location after insert or update of status
on public.podcast_episode_uploads for each row execute function private.capture_podcasting_engagement_location();
drop trigger if exists cr_capture_media_upload_location on public.podcast_media_uploads;
create trigger cr_capture_media_upload_location after insert or update of status,completed_at
on public.podcast_media_uploads for each row execute function private.capture_podcasting_engagement_location();
drop trigger if exists cr_capture_youtube_upload_location on public.youtube_upload_history;
create trigger cr_capture_youtube_upload_location after insert or update of status,completed_at
on public.youtube_upload_history for each row execute function private.capture_podcasting_engagement_location();

create or replace function private.backfill_podcasting_engagement_locations_from_presence()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if nullif(btrim(new.city),'') is null and nullif(btrim(new.region),'') is null and nullif(btrim(new.country_code),'') is null then return new; end if;
 perform private.record_podcasting_engagement_location('listen','cr_episode_listening_sessions',l.id,l.user_id,l.session_id,l.started_at)
 from public.cr_episode_listening_sessions l where l.session_id=new.session_id and l.started_at>=now()-interval '30 minutes';
 if new.user_id is not null then
  perform private.record_podcasting_engagement_location('upload','podcast_episode_uploads',u.id,u.uploaded_by,null,u.created_at)
  from public.podcast_episode_uploads u where u.uploaded_by=new.user_id and lower(coalesce(u.status,'')) in ('uploaded','completed','complete','success') and u.created_at>=now()-interval '30 minutes';
  perform private.record_podcasting_engagement_location('upload','podcast_media_uploads',u.id,u.user_id,null,coalesce(u.completed_at,u.created_at))
  from public.podcast_media_uploads u where u.user_id=new.user_id and lower(coalesce(u.status,'')) in ('uploaded','completed','complete','success') and coalesce(u.completed_at,u.created_at)>=now()-interval '30 minutes';
  perform private.record_podcasting_engagement_location('upload','youtube_upload_history',u.id,u.user_id,null,coalesce(u.completed_at,u.created_at))
  from public.youtube_upload_history u where u.user_id=new.user_id and lower(coalesce(u.status,''))='completed' and coalesce(u.completed_at,u.created_at)>=now()-interval '30 minutes';
 end if;
 return new;
end; $$;

drop trigger if exists cr_backfill_engagement_geo_from_presence on private.podcasting_live_presence_sessions;
create trigger cr_backfill_engagement_geo_from_presence after update of city,region,country_code
on private.podcasting_live_presence_sessions for each row execute function private.backfill_podcasting_engagement_locations_from_presence();

create or replace function private.podcasting_public_geo_activity_impl()
returns jsonb language sql stable security definer set search_path='' as $$
with bounds as (
 select (date_trunc('day',now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles') day_start,
 ((date_trunc('day',now() at time zone 'America/Los_Angeles')+interval '1 day') at time zone 'America/Los_Angeles') day_end
),
visits as (
 select l.city,l.region,l.country_code,count(distinct e.visitor_id)::bigint activity
 from public.podcasting_page_view_events e join public.podcasting_visitor_locations l on l.id=e.location_id cross join bounds b
 where e.created_at>=b.day_start and e.created_at<b.day_end and nullif(btrim(l.city),'') is not null
 group by l.city,l.region,l.country_code order by activity desc,l.city asc limit 5
),
listens as (
 select g.city,g.region,g.country_code,count(*)::bigint activity
 from private.podcasting_engagement_location_events g cross join bounds b
 where g.event_type='listen' and g.occurred_at>=b.day_start and g.occurred_at<b.day_end
 group by g.city,g.region,g.country_code order by activity desc,g.city asc limit 5
),
uploads as (
 select g.city,g.region,g.country_code,count(*)::bigint activity
 from private.podcasting_engagement_location_events g cross join bounds b
 where g.event_type='upload' and g.occurred_at>=b.day_start and g.occurred_at<b.day_end
 group by g.city,g.region,g.country_code order by activity desc,g.city asc limit 5
),
top_shows as (
 select p.id,p.title,count(s.id)::bigint activity from public.cr_episode_listening_sessions s
 join public.podcasts p on p.id=s.podcast_id cross join bounds b
 where s.started_at>=b.day_start and s.started_at<b.day_end
 group by p.id,p.title order by activity desc,p.title asc limit 5
),
top_episodes as (
 select e.id,e.title,p.title show_title,count(s.id)::bigint activity from public.cr_episode_listening_sessions s
 join public.podcast_episodes e on e.id=s.episode_id left join public.podcasts p on p.id=e.podcast_id cross join bounds b
 where s.started_at>=b.day_start and s.started_at<b.day_end
 group by e.id,e.title,p.title order by activity desc,e.title asc limit 5
)
select jsonb_build_object(
 'visits',coalesce((select jsonb_agg(to_jsonb(v) order by v.activity desc,v.city asc) from visits v),'[]'::jsonb),
 'listens',coalesce((select jsonb_agg(to_jsonb(l) order by l.activity desc,l.city asc) from listens l),'[]'::jsonb),
 'uploads',coalesce((select jsonb_agg(to_jsonb(u) order by u.activity desc,u.city asc) from uploads u),'[]'::jsonb),
 'shows',coalesce((select jsonb_agg(to_jsonb(sh) order by sh.activity desc,sh.title asc) from top_shows sh),'[]'::jsonb),
 'episodes',coalesce((select jsonb_agg(to_jsonb(ep) order by ep.activity desc,ep.title asc) from top_episodes ep),'[]'::jsonb),
 'period','today','timezone','America/Los_Angeles','generated_at',now()
);
$$;

-- Tie audio listening sessions to the same tab/session used by sitewide visitor presence.
create or replace function public.cr_record_episode_listening(
 p_episode_id uuid,p_session_id uuid,p_event_type text,p_position_seconds integer default 0,p_duration_seconds integer default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_episode record; v_position integer; v_duration integer; v_completed boolean;
begin
 if p_episode_id is null or p_session_id is null then raise exception 'Episode and listening session are required'; end if;
 if p_event_type not in ('start','progress','pause','ended') then raise exception 'Unsupported listening event'; end if;
 select e.id,e.podcast_id,e.duration_seconds into v_episode from public.podcast_episodes e join public.podcasts p on p.id=e.podcast_id
 where e.id=p_episode_id and e.status='published' and e.is_published is true and e.is_active is true and p.status='published';
 if not found then raise exception 'Published episode not found'; end if;
 v_duration:=case when coalesce(p_duration_seconds,v_episode.duration_seconds,0)>0 then least(86400,coalesce(p_duration_seconds,v_episode.duration_seconds)) else null end;
 v_position:=greatest(0,least(86400,coalesce(p_position_seconds,0)));
 if v_duration is not null then v_position:=least(v_position,v_duration); end if;
 v_completed:=p_event_type='ended' or (v_duration is not null and v_position>=ceil(v_duration*0.90));
 insert into public.cr_episode_listening_sessions(episode_id,podcast_id,session_id,user_id,max_position_seconds,duration_seconds,is_completed,completed_at,last_event_at)
 values(v_episode.id,v_episode.podcast_id,p_session_id,auth.uid(),v_position,v_duration,v_completed,case when v_completed then now() else null end,now())
 on conflict(episode_id,session_id) do update set
  user_id=coalesce(public.cr_episode_listening_sessions.user_id,excluded.user_id),
  max_position_seconds=greatest(public.cr_episode_listening_sessions.max_position_seconds,excluded.max_position_seconds),
  duration_seconds=coalesce(excluded.duration_seconds,public.cr_episode_listening_sessions.duration_seconds),
  is_completed=public.cr_episode_listening_sessions.is_completed or excluded.is_completed,
  completed_at=coalesce(public.cr_episode_listening_sessions.completed_at,excluded.completed_at),last_event_at=now();
 return jsonb_build_object('ok',true,'completed',v_completed);
end; $$;
revoke all on function public.cr_record_episode_listening(uuid,uuid,text,integer,integer) from public;
grant execute on function public.cr_record_episode_listening(uuid,uuid,text,integer,integer) to anon,authenticated;
