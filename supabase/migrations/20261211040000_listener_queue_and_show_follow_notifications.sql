create table if not exists public.podcast_listener_show_follows (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 podcast_id uuid not null references public.podcasts(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(user_id,podcast_id)
);
create index if not exists podcast_listener_show_follows_podcast_idx on public.podcast_listener_show_follows(podcast_id);
alter table public.podcast_listener_show_follows enable row level security;
drop policy if exists "Listeners manage their show follows" on public.podcast_listener_show_follows;
create policy "Listeners manage their show follows" on public.podcast_listener_show_follows
 for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
revoke all on public.podcast_listener_show_follows from anon,public;
grant select,insert,delete on public.podcast_listener_show_follows to authenticated;
create table if not exists public.podcast_listener_queue (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
 queue_order integer not null default 0,
 added_at timestamptz not null default now(),
 unique(user_id,episode_id)
);
create index if not exists podcast_listener_queue_order_idx on public.podcast_listener_queue(user_id,queue_order,added_at);
alter table public.podcast_listener_queue enable row level security;
drop policy if exists "Listeners manage their own queue" on public.podcast_listener_queue;
create policy "Listeners manage their own queue" on public.podcast_listener_queue
 for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
revoke all on public.podcast_listener_queue from anon,public;
grant select,insert,update,delete on public.podcast_listener_queue to authenticated;
create or replace function public.cr_notify_followers_new_episode()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.is_published is true and new.is_active is true and new.status='published'
    and (tg_op='INSERT' or old.is_published is distinct from true or old.status is distinct from 'published') then
  insert into public.podcast_listener_notifications(user_id,event_key,notification_type,title,body,target_url)
  select f.user_id,'episode:'||new.id::text,'new_episode','New episode: '||new.title,
   'A show you follow has published a new episode.','/podcasting/episode/?id='||new.id::text
  from public.podcast_listener_show_follows f where f.podcast_id=new.podcast_id
  on conflict(user_id,event_key) do nothing;
 end if; return new;
end; $$;
drop trigger if exists podcast_notify_followers_new_episode on public.podcast_episodes;
create trigger podcast_notify_followers_new_episode
 after insert or update of is_published,status,is_active on public.podcast_episodes
 for each row execute function public.cr_notify_followers_new_episode();