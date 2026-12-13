create or replace function public.crowtinuous_public_stats()
returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object(
 'submitted_ideas',(select count(*) from public.crowtinuous_ideas),
 'active_episodes',(select count(distinct e.id) from public.neverending_projects p join public.podcast_episodes e on e.id=p.podcast_episode_id where e.is_active is true),
 'longest_episode_title',(select coalesce(p.title,e.title) from public.neverending_projects p join public.podcast_episodes e on e.id=p.podcast_episode_id where greatest(coalesce(p.total_duration_seconds,0),coalesce(e.duration_seconds,0))>0 order by greatest(coalesce(p.total_duration_seconds,0),coalesce(e.duration_seconds,0)) desc limit 1),
 'longest_episode_seconds',(select greatest(coalesce(p.total_duration_seconds,0),coalesce(e.duration_seconds,0)) from public.neverending_projects p join public.podcast_episodes e on e.id=p.podcast_episode_id where greatest(coalesce(p.total_duration_seconds,0),coalesce(e.duration_seconds,0))>0 order by greatest(coalesce(p.total_duration_seconds,0),coalesce(e.duration_seconds,0)) desc limit 1)
 );
$$;
revoke all on function public.crowtinuous_public_stats() from public;
grant execute on function public.crowtinuous_public_stats() to anon,authenticated;
