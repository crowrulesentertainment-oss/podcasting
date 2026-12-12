create table if not exists public.podcast_listener_creator_favorites (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 creator_id uuid not null,
 created_at timestamptz not null default now(),
 unique(user_id,creator_id)
);
alter table public.podcast_listener_creator_favorites enable row level security;
drop policy if exists "Listeners manage favorite creators" on public.podcast_listener_creator_favorites;
create policy "Listeners manage favorite creators" on public.podcast_listener_creator_favorites
 for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
revoke all on public.podcast_listener_creator_favorites from anon,public;
grant select,insert,delete on public.podcast_listener_creator_favorites to authenticated;
create or replace function public.cr_notify_followers_new_episode()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare should_notify boolean := false;
begin
 if new.is_published is true and new.is_active is true and new.status='published' then
  if tg_op='INSERT' then should_notify := true;
  else should_notify := coalesce(old.is_published,false) is distinct from true
     or coalesce(old.is_active,false) is distinct from true
     or coalesce(old.status,'') is distinct from 'published';
  end if;
 end if;
 if should_notify then
  insert into public.podcast_listener_notifications(user_id,event_key,notification_type,title,body,target_url)
  select f.user_id,'episode:'||new.id::text,'new_episode','New episode: '||new.title,
   'A show you follow has published a new episode.','/podcasting/episode/?id='||new.id::text
  from public.podcast_listener_show_follows f where f.podcast_id=new.podcast_id
  on conflict(user_id,event_key) do nothing;
 end if;
 return new;
end; $$;