-- Phase 3.125 — disposable PostgreSQL episode-playlist transaction engine.
-- Synthetic CI fixture only. NEVER apply to hosted Supabase.
\set ON_ERROR_STOP on
begin;
create schema phase3125;
create schema phase3125_auth;
revoke all on schema phase3125_auth from public,anon;
grant usage on schema phase3125_auth to authenticated;
create function phase3125_auth.uid() returns uuid language sql stable set search_path=pg_catalog
as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
revoke all on function phase3125_auth.uid() from public,anon;
grant execute on function phase3125_auth.uid() to authenticated;

create table phase3125.shows(id uuid primary key, title text not null);
create table phase3125.episodes(
 id uuid primary key, show_id uuid not null references phase3125.shows(id),
 title text not null, published boolean not null
);
create table phase3125.playlists(
 id uuid primary key, owner_id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 80),
 description text check(description is null or length(description)<=500),
 is_public boolean not null default false,
 revision bigint not null default 1 check(revision>0),
 deleted_at timestamptz
);
create table phase3125.playlist_items(
 playlist_id uuid not null references phase3125.playlists(id) on delete cascade,
 episode_id uuid not null references phase3125.episodes(id) on delete restrict,
 position integer not null check(position>=0),
 primary key(playlist_id,episode_id),
 unique(playlist_id,position) deferrable initially deferred
);
create table phase3125.operations(
 owner_id uuid not null, operation_id uuid not null,
 playlist_id uuid not null, request jsonb not null, response jsonb not null,
 primary key(owner_id,operation_id)
);
alter table phase3125.playlists enable row level security;
alter table phase3125.playlist_items enable row level security;
alter table phase3125.operations enable row level security;
alter table phase3125.episodes enable row level security;
alter table phase3125.shows enable row level security;
create policy episode_catalog on phase3125.episodes for select to authenticated
 using(published and exists(select 1 from phase3125.shows s where s.id=show_id));
create policy show_catalog on phase3125.shows for select to authenticated using(true);
create policy playlist_owner on phase3125.playlists for all to authenticated
 using(owner_id=(select phase3125_auth.uid()) and (select phase3125_auth.uid()) is not null)
 with check(owner_id=(select phase3125_auth.uid()) and (select phase3125_auth.uid()) is not null);
create policy item_owner on phase3125.playlist_items for all to authenticated
 using(exists(select 1 from phase3125.playlists p where p.id=playlist_id and p.owner_id=(select phase3125_auth.uid())))
 with check(exists(select 1 from phase3125.playlists p where p.id=playlist_id and p.owner_id=(select phase3125_auth.uid()))
 and exists(select 1 from phase3125.episodes e where e.id=episode_id and e.published));
create policy operation_owner on phase3125.operations for all to authenticated
 using(owner_id=(select phase3125_auth.uid()) and (select phase3125_auth.uid()) is not null)
 with check(owner_id=(select phase3125_auth.uid()) and (select phase3125_auth.uid()) is not null);
revoke all on schema phase3125 from public,anon;
grant usage on schema phase3125 to authenticated;
grant select on phase3125.shows,phase3125.episodes to authenticated;
grant select,insert,update on phase3125.playlists to authenticated;
grant select,insert,update,delete on phase3125.playlist_items to authenticated;
grant select,insert on phase3125.operations to authenticated;

create function phase3125.apply_operation(
 p_playlist_id uuid,p_operation_id uuid,p_expected_revision bigint,
 p_action text,p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3125,phase3125_auth
as $$
declare
 v_owner uuid:=phase3125_auth.uid(); v_playlist phase3125.playlists%rowtype;
 v_prior phase3125.operations%rowtype; v_req jsonb; v_result jsonb;
 v_episode uuid; v_ids uuid[]; v_count integer; v_name text;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if p_playlist_id is null or p_operation_id is null or p_expected_revision is null or p_expected_revision<1
 or p_action is null or p_action not in ('episode.add','episode.remove','episode.reorder','playlist.update','playlist.delete')
 or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4096 then
 raise exception 'invalid request' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_req:=jsonb_build_object('playlist',p_playlist_id,'revision',p_expected_revision,'action',p_action,'payload',p_payload);
 select * into v_prior from phase3125.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_req then raise exception 'idempotency payload mismatch' using errcode='22023'; end if;
  return v_prior.response;
 end if;
 select * into v_playlist from phase3125.playlists where id=p_playlist_id for update;
 if not found or v_playlist.owner_id<>v_owner or v_playlist.deleted_at is not null then
  raise exception 'playlist unavailable' using errcode='P0002'; end if;
 if v_playlist.revision<>p_expected_revision then
  v_result:=jsonb_build_object('status','conflict','revision',v_playlist.revision,
   'episodes',(select coalesce(jsonb_agg(jsonb_build_object('episode_id',episode_id,'position',position) order by position),'[]'::jsonb)
   from phase3125.playlist_items where playlist_id=p_playlist_id));
 else
  if p_action in ('episode.add','episode.remove') then
   if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload ? 'episode_id')
    or jsonb_typeof(p_payload->'episode_id')<>'string' then raise exception 'invalid episode payload' using errcode='22023'; end if;
   begin v_episode:=(p_payload->>'episode_id')::uuid; exception when others then raise exception 'invalid episode id' using errcode='22023'; end;
   if p_action='episode.add' then
    if not exists(select 1 from phase3125.episodes where id=v_episode and published) then raise exception 'episode unavailable' using errcode='22023'; end if;
    select count(*) into v_count from phase3125.playlist_items where playlist_id=p_playlist_id;
    if v_count>=500 then raise exception 'playlist capacity reached' using errcode='22023'; end if;
    if not exists(select 1 from phase3125.playlist_items where playlist_id=p_playlist_id and episode_id=v_episode) then
     insert into phase3125.playlist_items values(p_playlist_id,v_episode,v_count);
    end if;
   else
    delete from phase3125.playlist_items where playlist_id=p_playlist_id and episode_id=v_episode;
    with ordered as(select episode_id,row_number() over(order by position)-1 pos from phase3125.playlist_items where playlist_id=p_playlist_id)
    update phase3125.playlist_items i set position=o.pos from ordered o
    where i.playlist_id=p_playlist_id and i.episode_id=o.episode_id;
   end if;
  elsif p_action='episode.reorder' then
   if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload ? 'ordered_episode_ids')
    or jsonb_typeof(p_payload->'ordered_episode_ids')<>'array'
    or jsonb_array_length(p_payload->'ordered_episode_ids')>500 then raise exception 'invalid reorder payload' using errcode='22023'; end if;
   begin select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_payload->'ordered_episode_ids'); exception when others then raise exception 'invalid episode list' using errcode='22023'; end;
   select count(*) into v_count from phase3125.playlist_items where playlist_id=p_playlist_id;
   if coalesce(array_length(v_ids,1),0)<>v_count or (select count(distinct x) from unnest(v_ids) x)<>v_count
   or exists(select 1 from unnest(v_ids) x where not exists(select 1 from phase3125.playlist_items i where i.playlist_id=p_playlist_id and i.episode_id=x)) then
    raise exception 'reorder must include every episode exactly once' using errcode='22023'; end if;
   set constraints all deferred;
   update phase3125.playlist_items i set position=u.ord-1
   from unnest(v_ids) with ordinality u(episode_id,ord)
   where i.playlist_id=p_playlist_id and i.episode_id=u.episode_id;
  elsif p_action='playlist.update' then
   if jsonb_typeof(p_payload->'name')<>'string' or (p_payload - array['name','description','is_public'])<>'{}'::jsonb
   or not(p_payload ? 'name') then raise exception 'invalid metadata payload' using errcode='22023'; end if;
   v_name:=btrim(p_payload->>'name');
   if length(v_name) not between 1 and 80 then raise exception 'invalid playlist name' using errcode='22023'; end if;
   if p_payload ? 'description' and jsonb_typeof(p_payload->'description') not in ('string','null') then raise exception 'invalid description' using errcode='22023'; end if;
   if p_payload ? 'is_public' and jsonb_typeof(p_payload->'is_public')<>'boolean' then raise exception 'invalid visibility' using errcode='22023'; end if;
   update phase3125.playlists set name=v_name,
    description=case when p_payload ? 'description' then p_payload->>'description' else description end,
    is_public=case when p_payload ? 'is_public' then (p_payload->>'is_public')::boolean else is_public end
   where id=p_playlist_id;
  elsif p_action='playlist.delete' then
   if p_payload<>'{}'::jsonb then raise exception 'delete payload must be empty' using errcode='22023'; end if;
   update phase3125.playlists set deleted_at=clock_timestamp() where id=p_playlist_id;
  end if;
  update phase3125.playlists set revision=revision+1 where id=p_playlist_id returning revision into v_playlist.revision;
  v_result:=jsonb_build_object('status','acknowledged','revision',v_playlist.revision,'operationId',p_operation_id);
 end if;
 insert into phase3125.operations values(v_owner,p_operation_id,p_playlist_id,v_req,v_result);
 return v_result;
end $$;
revoke all on function phase3125.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase3125.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

-- Playlist creation has its own idempotent operation ID and no client-chosen playlist ID.
alter table phase3125.operations alter column playlist_id drop not null;
create function phase3125.create_playlist(
 p_operation_id uuid,p_payload jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3125,phase3125_auth
as $create$
declare
 v_owner uuid:=phase3125_auth.uid(); v_prior phase3125.operations%rowtype;
 v_req jsonb; v_playlist_id uuid; v_result jsonb; v_name text;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if p_operation_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object'
 or pg_column_size(p_payload)>4096 or not(p_payload ? 'name')
 or jsonb_typeof(p_payload->'name')<>'string'
 or (p_payload - array['name','description','is_public'])<>'{}'::jsonb then
  raise exception 'invalid create payload' using errcode='22023';
 end if;
 v_name:=btrim(p_payload->>'name');
 if length(v_name) not between 1 and 80 then raise exception 'invalid playlist name' using errcode='22023'; end if;
 if p_payload ? 'description' and jsonb_typeof(p_payload->'description') not in ('string','null') then raise exception 'invalid description' using errcode='22023'; end if;
 if p_payload ? 'is_public' and jsonb_typeof(p_payload->'is_public')<>'boolean' then raise exception 'invalid visibility' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_req:=jsonb_build_object('action','playlist.create','payload',p_payload);
 select * into v_prior from phase3125.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_req then raise exception 'idempotency payload mismatch' using errcode='22023'; end if;
  return v_prior.response;
 end if;
 v_playlist_id:=gen_random_uuid();
 insert into phase3125.playlists(id,owner_id,name,description,is_public)
 values(v_playlist_id,v_owner,v_name,p_payload->>'description',coalesce((p_payload->>'is_public')::boolean,false));
 v_result:=jsonb_build_object('status','acknowledged','playlistId',v_playlist_id,'revision',1,'operationId',p_operation_id);
 insert into phase3125.operations(owner_id,operation_id,playlist_id,request,response)
 values(v_owner,p_operation_id,v_playlist_id,v_req,v_result);
 return v_result;
end $create$;
revoke all on function phase3125.create_playlist(uuid,jsonb) from public,anon;
grant execute on function phase3125.create_playlist(uuid,jsonb) to authenticated;

insert into phase3125.shows values
 ('12510000-0000-4000-8000-000000000001','Synthetic show');
insert into phase3125.episodes values
 ('12520000-0000-4000-8000-000000000001','12510000-0000-4000-8000-000000000001','Episode one',true),
 ('12520000-0000-4000-8000-000000000002','12510000-0000-4000-8000-000000000001','Episode two',true),
 ('12520000-0000-4000-8000-000000000003','12510000-0000-4000-8000-000000000001','Draft episode',false);
insert into phase3125.playlists(id,owner_id,name) values
 ('12530000-0000-4000-8000-000000000001','12540000-0000-4000-8000-000000000001','Alice playlist'),
 ('12530000-0000-4000-8000-000000000002','12540000-0000-4000-8000-000000000002','Bob playlist');

set local role authenticated;
select set_config('request.jwt.claim.sub','12540000-0000-4000-8000-000000000001',true);
do $test$
declare r jsonb; n integer; created jsonb; replay jsonb; new_playlist uuid;
begin
 created:=phase3125.create_playlist('12550000-0000-4000-8000-000000000008','{"name":"Offline-created playlist","description":"Synthetic","is_public":false}');
 new_playlist:=(created->>'playlistId')::uuid;
 if created->>'status'<>'acknowledged' or (created->>'revision')::int<>1 then raise exception 'playlist create failed'; end if;
 replay:=phase3125.create_playlist('12550000-0000-4000-8000-000000000008','{"name":"Offline-created playlist","description":"Synthetic","is_public":false}');
 if replay->>'playlistId'<>created->>'playlistId' then raise exception 'create idempotency returned a second playlist'; end if;
 if (select count(*) from phase3125.playlists where owner_id='12540000-0000-4000-8000-000000000001' and name='Offline-created playlist')<>1 then raise exception 'duplicate playlist created'; end if;
 r:=phase3125.apply_operation(new_playlist,'12550000-0000-4000-8000-000000000009',1,'episode.add','{"episode_id":"12520000-0000-4000-8000-000000000001"}');
 if r->>'status'<>'acknowledged' then raise exception 'dependent operation failed after canonical ID acknowledgement'; end if;
 begin
  perform phase3125.create_playlist('12550000-0000-4000-8000-000000000008','{"name":"Different payload"}');
  raise exception 'create idempotency payload mismatch accepted';
 exception when sqlstate '22023' then null; end;
 r:=phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000001',1,'episode.add','{"episode_id":"12520000-0000-4000-8000-000000000001"}');
 if r->>'status'<>'acknowledged' or (r->>'revision')::int<>2 then raise exception 'first add failed'; end if;
 r:=phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000002',2,'episode.add','{"episode_id":"12520000-0000-4000-8000-000000000002"}');
 if r->>'status'<>'acknowledged' then raise exception 'second add failed'; end if;
 r:=phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000003',3,'episode.reorder','{"ordered_episode_ids":["12520000-0000-4000-8000-000000000002","12520000-0000-4000-8000-000000000001"]}');
 if r->>'status'<>'acknowledged' then raise exception 'atomic reorder failed'; end if;
 if (select episode_id from phase3125.playlist_items where playlist_id='12530000-0000-4000-8000-000000000001' and position=0)<>'12520000-0000-4000-8000-000000000002' then raise exception 'reorder position mismatch'; end if;
 r:=phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000004',3,'episode.remove','{"episode_id":"12520000-0000-4000-8000-000000000001"}');
 if r->>'status'<>'conflict' then raise exception 'stale revision not rejected'; end if;
 r:=phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000001',1,'episode.add','{"episode_id":"12520000-0000-4000-8000-000000000001"}');
 if r->>'status'<>'acknowledged' then raise exception 'idempotent replay failed'; end if;
 if (select count(*) from phase3125.playlist_items where playlist_id='12530000-0000-4000-8000-000000000001')<>2 then raise exception 'duplicate replay mutated data'; end if;
 begin
  perform phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000005',4,'episode.reorder','{"ordered_episode_ids":["12520000-0000-4000-8000-000000000001"]}');
  raise exception 'incomplete reorder accepted';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3125.apply_operation('12530000-0000-4000-8000-000000000001','12550000-0000-4000-8000-000000000006',4,'episode.add','{"episode_id":"12520000-0000-4000-8000-000000000003"}');
  raise exception 'draft episode accepted';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3125.apply_operation('12530000-0000-4000-8000-000000000002','12550000-0000-4000-8000-000000000007',1,'episode.add','{"episode_id":"12520000-0000-4000-8000-000000000001"}');
  raise exception 'cross-owner write accepted';
 exception when sqlstate 'P0002' then null; end;
 if exists(select 1 from phase3125.playlists where id='12530000-0000-4000-8000-000000000002') then raise exception 'RLS leaked Bob playlist'; end if;
end $test$;
reset role;
rollback;
