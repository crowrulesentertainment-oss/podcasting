create table if not exists public.cr_episode_download_events (
  id uuid primary key default gen_random_uuid(),
  episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
  session_id uuid not null,
  created_at timestamptz not null default now(),
  constraint cr_episode_download_events_unique unique (episode_id, session_id)
);
create index if not exists cr_episode_download_events_episode_created_idx
  on public.cr_episode_download_events (episode_id, created_at desc);
alter table public.cr_episode_download_events enable row level security;
revoke all on public.cr_episode_download_events from anon, authenticated, public;

create or replace function public.cr_record_episode_download(p_episode_id uuid, p_session_id uuid)
returns bigint
language plpgsql
security definer
set search_path=''
as $$
declare v_count bigint;
begin
  if p_episode_id is null or p_session_id is null then
    raise exception 'Episode and download session are required';
  end if;
  if not exists (
    select 1 from public.podcast_episodes e
    join public.podcasts p on p.id=e.podcast_id
    where e.id=p_episode_id and e.audio_url is not null and e.audio_url <> ''
      and e.status='published' and e.is_published is true and e.is_active is true
      and p.status='published'
  ) then
    raise exception 'Published audio episode not found';
  end if;
  insert into public.cr_episode_download_events(episode_id,session_id)
  values(p_episode_id,p_session_id)
  on conflict (episode_id,session_id) do nothing;
  select count(*) into v_count
  from public.cr_episode_download_events d where d.episode_id=p_episode_id;
  return v_count;
end;
$$;
revoke all on function public.cr_record_episode_download(uuid,uuid) from public;
grant execute on function public.cr_record_episode_download(uuid,uuid) to anon, authenticated;

create or replace function public.cr_get_episode_download_counts(p_episode_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
  select coalesce(jsonb_object_agg(e.id::text, coalesce(d.downloads,0)), '{}'::jsonb)
  from public.podcast_episodes e
  join public.podcasts p on p.id=e.podcast_id
  left join (
    select episode_id, count(*) as downloads
    from public.cr_episode_download_events
    group by episode_id
  ) d on d.episode_id=e.id
  where e.id = any(coalesce(p_episode_ids, array[]::uuid[]))
    and e.audio_url is not null and e.audio_url <> ''
    and e.status='published' and e.is_published is true and e.is_active is true
    and p.status='published';
$$;
revoke all on function public.cr_get_episode_download_counts(uuid[]) from public;
grant execute on function public.cr_get_episode_download_counts(uuid[]) to anon, authenticated;
