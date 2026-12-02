-- Phase 5.28: member reactions, helpful replies, and group engagement notifications.
create table if not exists public.podcast_community_circle_post_reactions (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.podcast_community_circles(id) on delete cascade,
  post_id uuid not null references public.podcast_community_circle_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('like','insightful','celebrate')),
  created_at timestamptz not null default now(),
  constraint podcast_circle_post_reaction_once unique (post_id,user_id)
);

create index if not exists podcast_circle_post_reactions_circle_post_idx
  on public.podcast_community_circle_post_reactions(circle_id,post_id);

alter table public.podcast_community_circle_post_reactions enable row level security;
revoke all on table public.podcast_community_circle_post_reactions from anon, authenticated;
grant select,insert,delete on table public.podcast_community_circle_post_reactions to authenticated;

drop policy if exists "Circle members read post reactions" on public.podcast_community_circle_post_reactions;
create policy "Circle members read post reactions"
on public.podcast_community_circle_post_reactions for select to authenticated
using (private.crowspace_is_circle_member(circle_id));

drop policy if exists "Circle members add their own post reactions" on public.podcast_community_circle_post_reactions;
create policy "Circle members add their own post reactions"
on public.podcast_community_circle_post_reactions for insert to authenticated
with check (
  user_id = (select auth.uid())
  and private.crowspace_is_circle_member(circle_id)
  and exists (
    select 1 from public.podcast_community_circle_posts p
    where p.id = public.podcast_community_circle_post_reactions.post_id\n      and p.circle_id = public.podcast_community_circle_post_reactions.circle_id\n      and p.deleted_at is null
  )
);

drop policy if exists "Members remove their own post reactions" on public.podcast_community_circle_post_reactions;
create policy "Members remove their own post reactions"
on public.podcast_community_circle_post_reactions for delete to authenticated
using (user_id = (select auth.uid()) and private.crowspace_is_circle_member(circle_id));

alter table public.podcast_community_circle_replies
  add column if not exists is_helpful boolean not null default false,
  add column if not exists marked_helpful_by uuid references auth.users(id) on delete set null,
  add column if not exists marked_helpful_at timestamptz;

grant update (is_helpful,marked_helpful_by,marked_helpful_at)
on public.podcast_community_circle_replies to authenticated;

drop policy if exists "Circle moderators mark helpful replies" on public.podcast_community_circle_replies;
create policy "Circle moderators mark helpful replies"
on public.podcast_community_circle_replies for update to authenticated
using (private.crowspace_is_circle_moderator_or_owner(circle_id) or private.crowrules_is_admin_impl())
with check (private.crowspace_is_circle_moderator_or_owner(circle_id) or private.crowrules_is_admin_impl());

create or replace function private.notify_circle_engagement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_circle_id uuid;
  v_post_id uuid;
  v_author_id uuid;
  v_kind text;
  v_message text;
begin
  if tg_table_name = 'podcast_community_circle_posts' then
    if new.post_type <> 'announcement' or new.deleted_at is not null then
      return new;
    end if;
    v_circle_id := new.circle_id;
    insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
    select m.member_id,new.author_id,'group_announcement',
      'New group announcement: ' || left(regexp_replace(coalesce(new.body,''), '\s+', ' ', 'g'), 180),
      '/podcasting/groups.html?circle=' || new.circle_id::text || '#circle-post-' || new.id::text
    from public.podcast_community_circle_members m
    left join public.podcast_notification_preferences p on p.user_id=m.member_id
    where m.circle_id=new.circle_id and m.member_id<>new.author_id
      and coalesce(p.announcements_enabled,true);
    return new;
  end if;

  v_circle_id := new.circle_id;
  v_post_id := new.post_id;
  select p.author_id into v_author_id
  from public.podcast_community_circle_posts p
  where p.id=v_post_id and p.circle_id=v_circle_id and p.deleted_at is null;
  if v_author_id is null or v_author_id=new.author_id then
    return new;
  end if;
  insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
  select v_author_id,new.author_id,'group_discussion_reply',
    'A member replied to your group discussion.',
    '/podcasting/groups.html?circle=' || v_circle_id::text || '#circle-post-' || v_post_id::text
  from public.podcast_notification_preferences pref
  where pref.user_id=v_author_id and coalesce(pref.comments,true)
  union all
  select v_author_id,new.author_id,'group_discussion_reply',
    'A member replied to your group discussion.',
    '/podcasting/groups.html?circle=' || v_circle_id::text || '#circle-post-' || v_post_id::text
  where not exists (select 1 from public.podcast_notification_preferences pref where pref.user_id=v_author_id);
  return new;
end;
$$;

revoke all on function private.notify_circle_engagement() from public,anon,authenticated;

drop trigger if exists circle_announcement_notification on public.podcast_community_circle_posts;
create trigger circle_announcement_notification
after insert on public.podcast_community_circle_posts
for each row execute function private.notify_circle_engagement();

drop trigger if exists circle_reply_notification on public.podcast_community_circle_replies;
create trigger circle_reply_notification
after insert on public.podcast_community_circle_replies
for each row execute function private.notify_circle_engagement();
