-- Phase 5.58: live network media routes, connection telemetry and verified archive copies.
alter table public.podcast_documentary_festival_archive_handoffs
  add column if not exists archive_bucket text,
  add column if not exists archive_path text,
  add column if not exists verified_size_bytes bigint,
  add column if not exists verified_etag text,
  add column if not exists verification_method text check (verification_method is null or verification_method in ('size_etag','size_mime')),
  add column if not exists transfer_error text,
  add column if not exists transferred_at timestamptz;
create unique index if not exists cr_network_archive_recording_uidx
  on public.podcast_documentary_festival_archive_handoffs(festival_id,recording_id)
  where recording_id is not null;

create table if not exists public.podcast_documentary_festival_network_connections (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 route_id uuid not null references public.podcast_documentary_festival_camera_routes(id) on delete cascade,
 studio_id uuid not null,
 schedule_id uuid not null,
 side text not null check(side in ('source','target')),
 endpoint_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 connection_state text not null default 'connecting' check(connection_state in ('connecting','connected','disconnected','failed','closed')),
 ice_state text not null default 'new',
 rtt_ms numeric(10,2),
 bitrate_kbps numeric(12,2),
 packets_lost bigint not null default 0,
 frames_received bigint not null default 0,
 last_seen_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade,
 foreign key(schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 unique(endpoint_id)
);
create index if not exists cr_network_connections_route_idx
 on public.podcast_documentary_festival_network_connections(route_id,last_seen_at desc);
create index if not exists cr_network_connections_studio_idx
 on public.podcast_documentary_festival_network_connections(festival_id,studio_id,last_seen_at desc);
alter table public.podcast_documentary_festival_network_connections enable row level security;
revoke all on public.podcast_documentary_festival_network_connections from anon;
grant select,insert,update,delete on public.podcast_documentary_festival_network_connections to authenticated;

drop policy if exists cr_network_connections_read on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_read on public.podcast_documentary_festival_network_connections
for select to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
 or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
);
drop policy if exists cr_network_connections_insert on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_insert on public.podcast_documentary_festival_network_connections
for insert to authenticated with check (
 user_id=(select auth.uid()) and (
  exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
  or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
  or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
 )
);
drop policy if exists cr_network_connections_update on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_update on public.podcast_documentary_festival_network_connections
for update to authenticated using (
 user_id=(select auth.uid()) and (
  exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
  or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
  or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
 )
) with check (
 user_id=(select auth.uid()) and (
  exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
  or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
  or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
 )
);
drop policy if exists cr_network_connections_delete on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_delete on public.podcast_documentary_festival_network_connections
for delete to authenticated using(user_id=(select auth.uid()));

-- Endpoint users may read a route when they are assigned to either endpoint studio.
drop policy if exists cr_network_camera_routes_endpoint_read on public.podcast_documentary_festival_camera_routes;
create policy cr_network_camera_routes_endpoint_read on public.podcast_documentary_festival_camera_routes
for select to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
 or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=festival_id and a.user_id=(select auth.uid()) and a.studio_id in (source_studio_id,target_studio_id))
);

-- Private Realtime signaling is limited to authorized crew for the two route endpoints.
drop policy if exists cr_network_route_receive on realtime.messages;
create policy cr_network_route_receive on realtime.messages for select to authenticated using (
 extension in ('broadcast','presence')
 and (select realtime.topic()) ~ '^festival-network-route:[0-9a-fA-F-]{36}$'
 and exists (
  select 1 from public.podcast_documentary_festival_camera_routes r
  where r.id=split_part((select realtime.topic()),':',2)::uuid
   and r.status in ('approved','active')
   and (
    exists(select 1 from public.podcast_documentary_festivals f where f.id=r.festival_id and f.created_by=(select auth.uid()))
    or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=r.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
    or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=r.festival_id and a.user_id=(select auth.uid()) and a.studio_id in (r.source_studio_id,r.target_studio_id))
   )
 )
);
drop policy if exists cr_network_route_publish on realtime.messages;
create policy cr_network_route_publish on realtime.messages for insert to authenticated with check (
 extension in ('broadcast','presence')
 and (select realtime.topic()) ~ '^festival-network-route:[0-9a-fA-F-]{36}$'
 and exists (
  select 1 from public.podcast_documentary_festival_camera_routes r
  where r.id=split_part((select realtime.topic()),':',2)::uuid
   and r.status in ('approved','active')
   and (
    exists(select 1 from public.podcast_documentary_festivals f where f.id=r.festival_id and f.created_by=(select auth.uid()))
    or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=r.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
    or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=r.festival_id and a.user_id=(select auth.uid()) and a.studio_id in (r.source_studio_id,r.target_studio_id))
   )
 )
);

-- Authorized production leads can read the private source recording object and create/read
-- the verified archive copy inside the same private bucket.
drop policy if exists "Festival production leads read source recordings" on storage.objects;
create policy "Festival production leads read source recordings" on storage.objects
for select to authenticated using (
 bucket_id='crowrules-podcast-studio'
 and exists (
  select 1 from public.podcast_documentary_festival_recordings rec
  join public.podcast_documentary_festivals f on f.id=rec.festival_id
  where rec.storage_bucket=storage.objects.bucket_id and rec.storage_path=storage.objects.name
   and (f.created_by=(select auth.uid()) or exists(
    select 1 from public.podcast_documentary_festival_staff s
    where s.festival_id=f.id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager')
   ))
 )
);
drop policy if exists "Festival production leads create archive copies" on storage.objects;
create policy "Festival production leads create archive copies" on storage.objects
for insert to authenticated with check (
 bucket_id='crowrules-podcast-studio'
 and exists (
  select 1 from public.podcast_documentary_festival_archive_handoffs a
  join public.podcast_documentary_festivals f on f.id=a.festival_id
  where a.archive_bucket=storage.objects.bucket_id and a.archive_path=storage.objects.name
   and (f.created_by=(select auth.uid()) or exists(
    select 1 from public.podcast_documentary_festival_staff s
    where s.festival_id=f.id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager')
   ))
 )
);
drop policy if exists "Festival production leads read archive copies" on storage.objects;
create policy "Festival production leads read archive copies" on storage.objects
for select to authenticated using (
 bucket_id='crowrules-podcast-studio'
 and exists (
  select 1 from public.podcast_documentary_festival_archive_handoffs a
  join public.podcast_documentary_festivals f on f.id=a.festival_id
  where a.archive_bucket=storage.objects.bucket_id and a.archive_path=storage.objects.name
   and (f.created_by=(select auth.uid()) or exists(
    select 1 from public.podcast_documentary_festival_staff s
    where s.festival_id=f.id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager')
   ))
 )
);
