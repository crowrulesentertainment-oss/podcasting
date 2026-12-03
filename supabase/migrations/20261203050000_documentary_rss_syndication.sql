create or replace function private.publish_due_podcast_episodes()
returns integer language plpgsql security definer
set search_path to 'pg_catalog','public','private'
as $function$
declare v_episode record; v_changed integer; v_total integer := 0;
begin
 for v_episode in
  select e.id,e.podcast_id,e.scheduled_at,e.status
  from public.podcast_episodes e join public.podcasts p on p.id=e.podcast_id
  where e.status='scheduled' and e.scheduled_at is not null and e.scheduled_at<=now()
   and e.is_active=true and p.status='published' and e.access_level='free'
   and (nullif(btrim(e.audio_url),'') is not null or exists(
    select 1 from public.cr_creator_media_assets_62 a
    join public.podcast_creators pc on pc.podcast_id=e.podcast_id and pc.user_id=a.owner_id and pc.can_manage=true
    where a.id=e.media_asset_id and a.asset_type='audio' and a.bucket_id='crowrules-podcast-studio'
     and a.processing_status='ready' and a.media_metadata #>> '{transcoding,status}'='completed'
     and a.media_metadata #>> '{transcoding,derivatives,normalized_audio}' like a.owner_id::text||'/derivatives/'||a.id::text||'/%'
   ))
  order by e.scheduled_at asc for update of e skip locked limit 100
 loop
  update public.podcast_episodes set status='published',is_published=true,production_stage='published',
   published_at=coalesce(published_at,scheduled_at,now()),updated_at=now()
  where id=v_episode.id and status='scheduled';
  get diagnostics v_changed=row_count;
  if v_changed>0 then
   insert into public.podcast_episode_pipeline_events(episode_id,podcast_id,actor_id,event_type,from_status,to_status,message,metadata)
   values(v_episode.id,v_episode.podcast_id,null,'scheduled_publish','scheduled','published',
    'Episode automatically published by the release scheduler.',
    jsonb_build_object('scheduled_for',v_episode.scheduled_at,'published_at',now(),'source','supabase-cron'));
   v_total:=v_total+1;
  end if;
 end loop;
 return v_total;
end;$function$;