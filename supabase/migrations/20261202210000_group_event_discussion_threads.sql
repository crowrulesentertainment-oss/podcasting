-- Phase 5.27: link group discussion threads to group events.
alter table public.podcast_community_circle_posts
  add column if not exists event_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.podcast_community_circle_posts'::regclass
      and conname = 'podcast_community_circle_posts_event_id_fkey'
  ) then
    alter table public.podcast_community_circle_posts
      add constraint podcast_community_circle_posts_event_id_fkey
      foreign key (event_id)
      references public.podcast_community_circle_events(id)
      on delete set null;
  end if;
end $$;

create index if not exists podcast_community_circle_posts_event_idx
  on public.podcast_community_circle_posts(circle_id, event_id)
  where event_id is not null;

create or replace function private.validate_circle_post_event_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.event_id is not null and not exists (
    select 1
    from public.podcast_community_circle_events e
    where e.id = new.event_id
      and e.circle_id = new.circle_id
  ) then
    raise exception 'The linked event must belong to the same group as the discussion.';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_circle_post_event_link() from public, anon, authenticated;

drop trigger if exists validate_circle_post_event_link on public.podcast_community_circle_posts;
create trigger validate_circle_post_event_link
before insert or update of event_id, circle_id
on public.podcast_community_circle_posts
for each row execute function private.validate_circle_post_event_link();
