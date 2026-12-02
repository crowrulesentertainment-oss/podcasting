alter table public.community_events
  add column if not exists circle_id uuid references public.podcast_community_circles(id) on delete set null;

create index if not exists community_events_circle_starts_idx
  on public.community_events(circle_id, starts_at)
  where circle_id is not null;

alter table public.community_events
  drop constraint if exists community_events_group_visibility_check;
alter table public.community_events
  add constraint community_events_group_visibility_check
  check (
    (circle_id is null and visibility = 'public')
    or (circle_id is not null and visibility = 'members')
  );

drop policy if exists "Read public events" on public.community_events;
create policy "Read public events"
on public.community_events for select
to anon
using (status = 'published' and is_published = true and visibility = 'public' and circle_id is null);

create policy "Members read group events"
on public.community_events for select
to authenticated
using (
  (status = 'published' and is_published = true and visibility = 'public' and circle_id is null)
  or host_id = (select auth.uid())
  or (circle_id is not null and visibility = 'members' and private.crowspace_is_circle_member(circle_id))
);

drop policy if exists "Members create events" on public.community_events;
create policy "Members create events"
on public.community_events for insert
to authenticated
with check (
  host_id = (select auth.uid())
  and (
    (circle_id is null and visibility = 'public')
    or (circle_id is not null and visibility = 'members' and private.crowspace_is_circle_member(circle_id))
  )
);

drop policy if exists "Hosts update events" on public.community_events;
create policy "Hosts update events"
on public.community_events for update
to authenticated
using (host_id = (select auth.uid()))
with check (
  host_id = (select auth.uid())
  and (
    (circle_id is null and visibility = 'public')
    or (circle_id is not null and visibility = 'members' and private.crowspace_is_circle_member(circle_id))
  )
);
