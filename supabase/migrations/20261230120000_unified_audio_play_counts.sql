-- Keep published audio play counters synchronized with one row per actual playback session.
-- podcast_episodes.total_plays is a generated alias of play_count; update play_count only.
update public.podcast_episodes e
set play_count = greatest(coalesce(e.play_count,0), coalesce(l.session_count,0))
from (
  select episode_id, count(*)::bigint as session_count
  from public.cr_episode_listening_sessions
  group by episode_id
) l
where l.episode_id = e.id;

update public.podcasts p
set total_plays = greatest(
  coalesce(p.total_plays,0),
  coalesce((
    select sum(coalesce(e.play_count,0))
    from public.podcast_episodes e
    where e.podcast_id=p.id
  ),0)
)
where exists (select 1 from public.podcast_episodes e where e.podcast_id=p.id);

create or replace function public.cr_sync_audio_play_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.podcast_episodes
  set play_count = coalesce(play_count,0) + 1
  where id = new.episode_id;

  update public.podcasts
  set total_plays = coalesce(total_plays,0) + 1
  where id = new.podcast_id;

  return new;
end;
$$;

revoke all on function public.cr_sync_audio_play_counters() from public, anon, authenticated;
drop trigger if exists cr_sync_audio_play_counters_after_insert on public.cr_episode_listening_sessions;
create trigger cr_sync_audio_play_counters_after_insert
after insert on public.cr_episode_listening_sessions
for each row execute function public.cr_sync_audio_play_counters();

comment on function public.cr_sync_audio_play_counters() is
'Internal trigger function: increments published episode and show audio-play counters once per unique listening-session insert.';
