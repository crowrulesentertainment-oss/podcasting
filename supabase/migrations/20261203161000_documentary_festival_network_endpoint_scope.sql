-- Phase 5.58: tighten endpoint ownership and allow assigned source-studio relays.
create unique index if not exists cr_network_camera_route_festival_uidx
 on public.podcast_documentary_festival_camera_routes(id,festival_id);
alter table public.podcast_documentary_festival_network_connections
 add constraint cr_network_connections_route_festival_fk
 foreign key(route_id,festival_id)
 references public.podcast_documentary_festival_camera_routes(id,festival_id) on delete cascade;

drop policy if exists cr_network_connections_read on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_read on public.podcast_documentary_festival_network_connections
for select to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_network_connections.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_network_connections.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
 or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=podcast_documentary_festival_network_connections.festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
);
drop policy if exists cr_network_connections_insert on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_insert on public.podcast_documentary_festival_network_connections
for insert to authenticated with check (
 user_id=(select auth.uid()) and (
  exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_network_connections.festival_id and f.created_by=(select auth.uid()))
  or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_network_connections.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
  or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=podcast_documentary_festival_network_connections.festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
 )
);
drop policy if exists cr_network_connections_update on public.podcast_documentary_festival_network_connections;
create policy cr_network_connections_update on public.podcast_documentary_festival_network_connections
for update to authenticated using (
 user_id=(select auth.uid()) and (
  exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_network_connections.festival_id and f.created_by=(select auth.uid()))
  or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_network_connections.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
  or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=podcast_documentary_festival_network_connections.festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
 )
) with check (
 user_id=(select auth.uid()) and (
  exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_network_connections.festival_id and f.created_by=(select auth.uid()))
  or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_network_connections.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
  or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=podcast_documentary_festival_network_connections.festival_id and a.studio_id=podcast_documentary_festival_network_connections.studio_id and a.user_id=(select auth.uid()))
 )
);
drop policy if exists cr_network_camera_routes_endpoint_read on public.podcast_documentary_festival_camera_routes;
create policy cr_network_camera_routes_endpoint_read on public.podcast_documentary_festival_camera_routes
for select to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_camera_routes.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_camera_routes.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
 or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=podcast_documentary_festival_camera_routes.festival_id and a.user_id=(select auth.uid()) and a.studio_id in (podcast_documentary_festival_camera_routes.source_studio_id,podcast_documentary_festival_camera_routes.target_studio_id))
);

create or replace function private.cr_validate_network_connection()
returns trigger language plpgsql set search_path = ''
as $$
declare r record;
begin
 select source_studio_id,target_studio_id,source_schedule_id,target_schedule_id
 into r from public.podcast_documentary_festival_camera_routes
 where id=new.route_id and festival_id=new.festival_id;
 if not found then raise exception 'Network route not found for this festival'; end if;
 if new.side='source' and (new.studio_id<>r.source_studio_id or new.schedule_id<>r.source_schedule_id) then
  raise exception 'Source endpoint does not match the approved source studio and event';
 end if;
 if new.side='target' and (new.studio_id<>r.target_studio_id or new.schedule_id<>r.target_schedule_id) then
  raise exception 'Target endpoint does not match the approved destination studio and event';
 end if;
 return new;
end;
$$;
revoke all on function private.cr_validate_network_connection() from public,anon,authenticated;
drop trigger if exists cr_validate_network_connection on public.podcast_documentary_festival_network_connections;
create trigger cr_validate_network_connection before insert or update on public.podcast_documentary_festival_network_connections
for each row execute function private.cr_validate_network_connection();

drop policy if exists cr_network_source_room_receive on realtime.messages;
create policy cr_network_source_room_receive on realtime.messages for select to authenticated using (
 extension in ('broadcast','presence')
 and (select realtime.topic()) ~ '^festival-remote:[0-9a-fA-F-]{36}:production$'
 and exists(
  select 1 from public.podcast_documentary_festival_camera_routes r
  where r.source_schedule_id=split_part((select realtime.topic()),':',2)::uuid and r.status in ('approved','active')
   and (
    exists(select 1 from public.podcast_documentary_festivals f where f.id=r.festival_id and f.created_by=(select auth.uid()))
    or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=r.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
    or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=r.festival_id and a.studio_id=r.source_studio_id and a.user_id=(select auth.uid()) and a.availability in ('available','tentative','on_call'))
   )
 )
);
drop policy if exists cr_network_source_room_publish on realtime.messages;
create policy cr_network_source_room_publish on realtime.messages for insert to authenticated with check (
 extension in ('broadcast','presence')
 and (select realtime.topic()) ~ '^festival-remote:[0-9a-fA-F-]{36}:production$'
 and exists(
  select 1 from public.podcast_documentary_festival_camera_routes r
  where r.source_schedule_id=split_part((select realtime.topic()),':',2)::uuid and r.status in ('approved','active')
   and (
    exists(select 1 from public.podcast_documentary_festivals f where f.id=r.festival_id and f.created_by=(select auth.uid()))
    or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=r.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
    or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=r.festival_id and a.studio_id=r.source_studio_id and a.user_id=(select auth.uid()) and a.availability in ('available','tentative','on_call'))
   )
 )
);