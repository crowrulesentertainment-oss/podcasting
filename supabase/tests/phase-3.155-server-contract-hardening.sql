-- Phase 3.155 — owner-scoped idempotency, tombstones, no-op and reorder verification.
-- CI-only fixture. NEVER apply to hosted Supabase.
\set ON_ERROR_STOP on
begin;

create schema phase3150;
create schema phase3150_auth;
revoke all on schema phase3150_auth from public,anon;
grant usage on schema phase3150_auth to authenticated;

create function phase3150_auth.uid() returns uuid
language sql stable set search_path=pg_catalog
as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
revoke all on function phase3150_auth.uid() from public,anon;
grant execute on function phase3150_auth.uid() to authenticated;

create table phase3150.shows(id uuid primary key,title text not null);
create table phase3150.episodes(
 id uuid primary key,show_id uuid not null references phase3150.shows(id),
 title text not null,published boolean not null
);
create table phase3150.playlists(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 60),
 description text check(description is null or length(description)<=500),
 is_public boolean not null default false,
 revision bigint not null default 1 check(revision>0),
 deleted_at timestamptz
);
create table phase3150.playlist_items(
 playlist_id uuid not null references phase3150.playlists(id),
 episode_id uuid not null references phase3150.episodes(id),
 position integer not null check(position>=0),
 primary key(playlist_id,episode_id),
 unique(playlist_id,position) deferrable initially deferred
);
create table phase3150.operations(
 owner_id uuid not null,operation_id uuid not null,playlist_id uuid,
 request jsonb not null,response jsonb not null,created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,operation_id)
);

alter table phase3150.shows enable row level security;
alter table phase3150.episodes enable row level security;
alter table phase3150.playlists enable row level security;
alter table phase3150.playlist_items enable row level security;
alter table phase3150.operations enable row level security;

create policy show_read on phase3150.shows for select to authenticated using(true);
create policy episode_read on phase3150.episodes for select to authenticated using(published);
create policy playlist_owner on phase3150.playlists for all to authenticated
 using(owner_id=(select phase3150_auth.uid()) and (select phase3150_auth.uid()) is not null)
 with check(owner_id=(select phase3150_auth.uid()) and (select phase3150_auth.uid()) is not null);
create policy item_owner on phase3150.playlist_items for all to authenticated
 using(exists(select 1 from phase3150.playlists p where p.id=playlist_id and p.owner_id=(select phase3150_auth.uid())))
 with check(exists(select 1 from phase3150.playlists p where p.id=playlist_id and p.owner_id=(select phase3150_auth.uid()))
 and exists(select 1 from phase3150.episodes e where e.id=episode_id and e.published));
create policy operation_owner on phase3150.operations for all to authenticated
 using(owner_id=(select phase3150_auth.uid()) and (select phase3150_auth.uid()) is not null)
 with check(owner_id=(select phase3150_auth.uid()) and (select phase3150_auth.uid()) is not null);

revoke all on schema phase3150 from public,anon;
grant usage on schema phase3150 to authenticated;
grant select on phase3150.shows,phase3150.episodes to authenticated;
grant select,insert,update on phase3150.playlists to authenticated;
grant select,insert,update,delete on phase3150.playlist_items to authenticated;
grant select,insert on phase3150.operations to authenticated;

create function phase3150.create_playlist(p_operation_id uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3150,phase3150_auth
as $$
declare
 v_owner uuid:=phase3150_auth.uid();v_prior phase3150.operations%rowtype;
 v_request jsonb;v_id uuid;v_response jsonb;v_name text;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000';end if;
 if p_operation_id is null or p_payload is null or pg_column_size(p_payload)>8192 or jsonb_typeof(p_payload)<>'object'
 or (select count(*) from jsonb_object_keys(p_payload))<>3
 or not(p_payload ?& array['name','description','is_public'])
 or jsonb_typeof(p_payload->'name')<>'string'
 or (p_payload->>'name') is null
 or jsonb_typeof(p_payload->'is_public')<>'boolean'
 or (jsonb_typeof(p_payload->'description') not in ('string','null')) then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 v_name:=btrim(p_payload->>'name');
 if length(v_name) not between 1 and 60 or (p_payload->>'description' is not null and length(p_payload->>'description')>500) then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_request:=jsonb_build_object('protocol','episode-playlist-sync/v1','action','playlist.create','payload',p_payload);
 select * into v_prior from phase3150.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_request then raise exception 'idempotency_key_reused' using errcode='22023';end if;
  return v_prior.response;
 end if;
 v_id:=gen_random_uuid();
 insert into phase3150.playlists(id,owner_id,name,description,is_public)
 values(v_id,v_owner,v_name,p_payload->>'description',(p_payload->>'is_public')::boolean);
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',p_operation_id,
 'status','acknowledged','revision',1,'playlist_id',v_id);
 insert into phase3150.operations(owner_id,operation_id,playlist_id,request,response)
 values(v_owner,p_operation_id,v_id,v_request,v_response);
 return v_response;
end $$;
revoke all on function phase3150.create_playlist(uuid,jsonb) from public,anon;
grant execute on function phase3150.create_playlist(uuid,jsonb) to authenticated;

create function phase3150.apply_operation(
 p_operation_id uuid,p_playlist_id uuid,p_expected_revision bigint,p_action text,p_payload jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3150,phase3150_auth
as $$
declare
 v_owner uuid:=phase3150_auth.uid();v_playlist phase3150.playlists%rowtype;
 v_prior phase3150.operations%rowtype;v_request jsonb;v_response jsonb;
 v_episode uuid;v_ids uuid[];v_count integer;v_changed boolean:=false;
 v_name text;v_description text;v_public boolean;v_snapshot jsonb;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000';end if;
 if p_operation_id is null or p_playlist_id is null or p_expected_revision is null or p_expected_revision<1
 or p_action is null or p_action not in ('playlist.update','episode.add','episode.remove','episode.reorder','playlist.delete')
 or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>8192 then
  raise exception 'invalid_request' using errcode='22023';
 end if;
 if p_action='playlist.update' then
  if (select count(*) from jsonb_object_keys(p_payload))<>3 or not(p_payload ?& array['name','description','is_public'])
   or jsonb_typeof(p_payload->'name')<>'string' or jsonb_typeof(p_payload->'is_public')<>'boolean'
   or jsonb_typeof(p_payload->'description') not in ('string','null') then
   raise exception 'invalid_request' using errcode='22023';end if;
  v_name:=btrim(p_payload->>'name');v_description:=p_payload->>'description';v_public:=(p_payload->>'is_public')::boolean;
  if length(v_name) not between 1 and 60 or (v_description is not null and length(v_description)>500) then
   raise exception 'invalid_request' using errcode='22023';end if;
 elsif p_action in ('episode.add','episode.remove') then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload ? 'episode_id') or jsonb_typeof(p_payload->'episode_id')<>'string' then
   raise exception 'invalid_request' using errcode='22023';end if;
  begin v_episode:=(p_payload->>'episode_id')::uuid;exception when invalid_text_representation then
   raise exception 'invalid_request' using errcode='22023';end;
 elsif p_action='episode.reorder' then
  if (select count(*) from jsonb_object_keys(p_payload))<>1 or not(p_payload ? 'ordered_episode_ids')
   or jsonb_typeof(p_payload->'ordered_episode_ids')<>'array'
   or jsonb_array_length(p_payload->'ordered_episode_ids')>500 then
   raise exception 'invalid_request' using errcode='22023';end if;
  begin select coalesce(array_agg(value::uuid order by ordinality),'{}'::uuid[]) into v_ids
   from jsonb_array_elements_text(p_payload->'ordered_episode_ids') with ordinality;
  exception when invalid_text_representation then raise exception 'invalid_request' using errcode='22023';end;
 elsif p_action='playlist.delete' then
  if (select count(*) from jsonb_object_keys(p_payload))<>0 then raise exception 'invalid_request' using errcode='22023';end if;
 end if;

 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_request:=jsonb_build_object('protocol','episode-playlist-sync/v1','playlist_id',p_playlist_id,
 'expected_revision',p_expected_revision,'action',p_action,'payload',p_payload);
 select * into v_prior from phase3150.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_request then raise exception 'idempotency_key_reused' using errcode='22023';end if;
  return v_prior.response;
 end if;

 select * into v_playlist from phase3150.playlists where id=p_playlist_id and owner_id=v_owner for update;
 if not found then raise exception 'forbidden_or_not_found' using errcode='P1502';end if;
 if v_playlist.deleted_at is not null then raise exception 'playlist_deleted' using errcode='P1501';end if;

 if v_playlist.revision<>p_expected_revision then
  select jsonb_build_object('playlist_id',p_playlist_id,'name',v_playlist.name,'description',v_playlist.description,
   'is_public',v_playlist.is_public,'ordered_episode_ids',
   coalesce((select jsonb_agg(episode_id order by position) from phase3150.playlist_items where playlist_id=p_playlist_id),'[]'::jsonb))
   into v_snapshot;
  return jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',p_operation_id,
   'status','conflict','revision',v_playlist.revision,'server_snapshot',v_snapshot);
 end if;

 if p_action='episode.add' then
  if not exists(select 1 from phase3150.episodes where id=v_episode and published) then
   raise exception 'episode_unavailable' using errcode='22023';end if;
  if not exists(select 1 from phase3150.playlist_items where playlist_id=p_playlist_id and episode_id=v_episode) then
   select count(*) into v_count from phase3150.playlist_items where playlist_id=p_playlist_id;
   if v_count>=500 then raise exception 'playlist_capacity_reached' using errcode='22023';end if;
   insert into phase3150.playlist_items(playlist_id,episode_id,position) values(p_playlist_id,v_episode,v_count);
   v_changed:=true;
  end if;
 elsif p_action='episode.remove' then
  delete from phase3150.playlist_items where playlist_id=p_playlist_id and episode_id=v_episode;
  v_changed:=found;
  if v_changed then
   with ordered as(select episode_id,row_number() over(order by position)-1 as new_position
    from phase3150.playlist_items where playlist_id=p_playlist_id)
   update phase3150.playlist_items i set position=o.new_position
    from ordered o where i.playlist_id=p_playlist_id and i.episode_id=o.episode_id;
  end if;
 elsif p_action='episode.reorder' then
  select count(*) into v_count from phase3150.playlist_items where playlist_id=p_playlist_id;
  if coalesce(array_length(v_ids,1),0)<>v_count
   or (select count(distinct x) from unnest(v_ids) x)<>v_count
   or exists(select 1 from unnest(v_ids) x where not exists(
     select 1 from phase3150.playlist_items i where i.playlist_id=p_playlist_id and i.episode_id=x)) then
   raise exception 'reorder_membership_mismatch' using errcode='22023';end if;
  select exists(select 1 from unnest(v_ids) with ordinality u(id,n)
   join phase3150.playlist_items i on i.playlist_id=p_playlist_id and i.episode_id=u.id
   where i.position<>u.n-1) into v_changed;
  if v_changed then
   set constraints all deferred;
   update phase3150.playlist_items i set position=u.n-1
    from unnest(v_ids) with ordinality u(id,n)
    where i.playlist_id=p_playlist_id and i.episode_id=u.id;
  end if;
 elsif p_action='playlist.update' then
  v_changed:=v_playlist.name<>v_name or v_playlist.description is distinct from v_description or v_playlist.is_public<>v_public;
  if v_changed then update phase3150.playlists set name=v_name,description=v_description,is_public=v_public where id=p_playlist_id;end if;
 elsif p_action='playlist.delete' then
  update phase3150.playlists set deleted_at=clock_timestamp() where id=p_playlist_id;
  v_changed:=true;
 end if;

 if v_changed then
  update phase3150.playlists set revision=revision+1 where id=p_playlist_id returning * into v_playlist;
 end if;
 v_response:=jsonb_build_object('protocol','episode-playlist-sync/v1','operation_id',p_operation_id,
  'status','acknowledged','revision',v_playlist.revision,'playlist_id',p_playlist_id);
 insert into phase3150.operations(owner_id,operation_id,playlist_id,request,response)
 values(v_owner,p_operation_id,p_playlist_id,v_request,v_response);
 return v_response;
end $$;
revoke all on function phase3150.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase3150.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

insert into phase3150.shows values('15010000-0000-4000-8000-000000000001','Synthetic show');
insert into phase3150.episodes values
 ('15020000-0000-4000-8000-000000000001','15010000-0000-4000-8000-000000000001','Episode one',true),
 ('15020000-0000-4000-8000-000000000002','15010000-0000-4000-8000-000000000001','Episode two',true),
 ('15020000-0000-4000-8000-000000000003','15010000-0000-4000-8000-000000000001','Draft episode',false);

-- Exercise all actions and security boundaries under the authenticated role.
set role authenticated;
select set_config('request.jwt.claim.sub','15000000-0000-4000-8000-000000000001',false);
do $test$
declare
 c jsonb; r jsonb; pid uuid; op uuid:='15030000-0000-4000-8000-000000000001';
 e1 uuid:='15020000-0000-4000-8000-000000000001';e2 uuid:='15020000-0000-4000-8000-000000000002';
begin
 c:=phase3150.create_playlist(op,'{"name":"Road stories","description":null,"is_public":false}'::jsonb);
 pid:=(c->>'playlist_id')::uuid;
 if c->>'status'<>'acknowledged' or c->>'revision'<>'1' then raise exception 'create failed';end if;
 if phase3150.create_playlist(op,'{"name":"Road stories","description":null,"is_public":false}'::jsonb)<>c then raise exception 'create replay changed response';end if;
 if (select count(*) from phase3150.playlists where id=pid)<>1 then raise exception 'create replay duplicated playlist';end if;
 begin perform phase3150.create_playlist(op,'{"name":"Different","description":null,"is_public":false}'::jsonb);raise exception 'create idempotency mismatch accepted';
 exception when sqlstate '22023' then null;end;

 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000002',pid,1,'episode.add',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'2' then raise exception 'add failed';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000003',pid,2,'episode.add',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'2' then raise exception 'duplicate membership changed revision';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000004',pid,2,'episode.add',jsonb_build_object('episode_id',e2));
 if r->>'revision'<>'3' then raise exception 'second add failed';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000005',pid,3,'episode.reorder',jsonb_build_object('ordered_episode_ids',jsonb_build_array(e2,e1)));
 if r->>'revision'<>'4' then raise exception 'reorder failed';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000006',pid,1,'episode.remove',jsonb_build_object('episode_id',e1));
 if r->>'status'<>'conflict' or r->>'revision'<>'4' or not(r ? 'server_snapshot') then raise exception 'stale revision did not return canonical conflict';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000007',pid,4,'playlist.update','{"name":"Road stories 2","description":"Updated","is_public":true}'::jsonb);
 if r->>'revision'<>'5' then raise exception 'metadata update failed';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000008',pid,5,'episode.remove',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'6' then raise exception 'remove failed';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000009',pid,6,'episode.remove',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'6' then raise exception 'nonmember remove changed revision';end if;
 begin perform phase3150.apply_operation('15030000-0000-4000-8000-00000000000a',pid,6,'episode.add',jsonb_build_object('episode_id','15020000-0000-4000-8000-000000000003'));raise exception 'draft episode accepted';
 exception when sqlstate '22023' then null;end;
  r:=phase3150.apply_operation('15030000-0000-4000-8000-00000000000b',pid,6,'playlist.delete','{}'::jsonb);
 if r->>'revision'<>'7' then raise exception 'delete failed';end if;
 -- Exact delete replay after tombstoning must return the original acknowledgement.
 if phase3150.apply_operation('15030000-0000-4000-8000-00000000000b',pid,6,'playlist.delete','{}'::jsonb)<>r then
  raise exception 'exact delete replay after tombstone changed response';end if;
 begin perform phase3150.apply_operation('15030000-0000-4000-8000-00000000000c',pid,7,'episode.add',jsonb_build_object('episode_id',e2));raise exception 'write after delete accepted';
 exception when others then if SQLSTATE<>'P1501' then raise;end if;end;
end $test$;



-- Phase 3.155: deterministic no-op, reorder and operation-ledger checks.
do $phase3155_noops$
declare
 pid uuid; r jsonb; e1 uuid:='15020000-0000-4000-8000-000000000001';
 e2 uuid:='15020000-0000-4000-8000-000000000002';
begin
 r:=phase3150.create_playlist('15030000-0000-4000-8000-000000000051',
  '{"name":"No-op verification","description":null,"is_public":false}'::jsonb);
 pid:=(r->>'playlist_id')::uuid;
 -- Replacing metadata with identical values is a successful no-op.
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000052',pid,1,'playlist.update',
  '{"name":"No-op verification","description":null,"is_public":false}'::jsonb);
 if r->>'revision'<>'1' then raise exception 'identical metadata update incremented revision';end if;
 -- Empty reorder is the complete membership set for an empty playlist.
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000053',pid,1,'episode.reorder',
  '{"ordered_episode_ids":[]}'::jsonb);
 if r->>'revision'<>'1' then raise exception 'empty reorder incremented revision';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000054',pid,1,'episode.add',jsonb_build_object('episode_id',e1));
 if r->>'revision'<>'2' then raise exception 'first membership add failed';end if;
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000055',pid,2,'episode.add',jsonb_build_object('episode_id',e2));
 if r->>'revision'<>'3' then raise exception 'second membership add failed';end if;
 -- Reordering to the current order is a no-op and does not increment revision.
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000056',pid,3,'episode.reorder',
  jsonb_build_object('ordered_episode_ids',jsonb_build_array(e1,e2)));
 if r->>'revision'<>'3' then raise exception 'identical reorder incremented revision';end if;
 if (select count(*) from phase3150.playlist_items where playlist_id=pid)<>2
  or (select min(position) from phase3150.playlist_items where playlist_id=pid)<>0
  or (select max(position) from phase3150.playlist_items where playlist_id=pid)<>1 then
  raise exception 'reorder positions are not a contiguous canonical sequence';end if;
 -- Every accepted no-op remains replayable through the idempotency ledger.
 if (select count(*) from phase3150.operations where playlist_id=pid
   and operation_id in ('15030000-0000-4000-8000-000000000052','15030000-0000-4000-8000-000000000053','15030000-0000-4000-8000-000000000056'))<>3 then
  raise exception 'accepted no-op did not persist idempotency acknowledgement';end if;
end $phase3155_noops$;

-- Phase 3.153 adversarial validation: malformed action/payload/revision requests.
do $adversarial$
declare pid uuid; r jsonb; e1 uuid:='15020000-0000-4000-8000-000000000001';
begin
 r:=phase3150.create_playlist('15030000-0000-4000-8000-000000000031',
  '{"name":"Adversarial","description":null,"is_public":false}'::jsonb);
 pid:=(r->>'playlist_id')::uuid;
 -- NULL and unknown action names must not fall through to a revision increment.
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000032',pid,1,null,'{}'::jsonb);
  raise exception 'null action accepted' using errcode='P1531';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000033',pid,1,'playlist.purge','{}'::jsonb);
  raise exception 'unknown action accepted' using errcode='P1532';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000034',pid,0,'episode.add',jsonb_build_object('episode_id',e1));
  raise exception 'zero revision accepted' using errcode='P1533';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000035',pid,1,'episode.add',jsonb_build_object('episode_id','not-a-uuid'));
  raise exception 'malformed episode UUID accepted' using errcode='P1534';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000036',pid,1,'playlist.update',
   '{"name":"A","description":null,"is_public":false,"unexpected":true}'::jsonb);
  raise exception 'extra update payload key accepted' using errcode='P1535';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000037',pid,1,'episode.reorder',
   jsonb_build_object('ordered_episode_ids',jsonb_build_array(e1,e1)));
  raise exception 'duplicate reorder member accepted' using errcode='P1536';
 exception when sqlstate '22023' then null; end;
 -- Invalid attempts must not change revision or create idempotency ledger rows.
 if (select revision from phase3150.playlists where id=pid)<>1 then
  raise exception 'invalid request changed playlist revision'; end if;
 if exists(select 1 from phase3150.operations where playlist_id=pid
   and operation_id in (
    '15030000-0000-4000-8000-000000000032','15030000-0000-4000-8000-000000000033',
    '15030000-0000-4000-8000-000000000034','15030000-0000-4000-8000-000000000035',
    '15030000-0000-4000-8000-000000000036','15030000-0000-4000-8000-000000000037')) then
  raise exception 'invalid request consumed idempotency ledger'; end if;
 -- A stable key cannot be reused for another operation payload.
 r:=phase3150.apply_operation('15030000-0000-4000-8000-000000000038',pid,1,'episode.add',
  jsonb_build_object('episode_id',e1));
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000038',pid,2,'episode.remove',
   jsonb_build_object('episode_id',e1));
  raise exception 'altered idempotency request accepted' using errcode='P1537';
 exception when sqlstate '22023' then null; end;
 if (select revision from phase3150.playlists where id=pid)<>2 then
  raise exception 'altered replay mutated playlist'; end if;
end $adversarial$;

-- A second authenticated principal cannot see or mutate the first owner's playlist.
select set_config('request.jwt.claim.sub','15000000-0000-4000-8000-000000000002',false);
do $isolation$
declare pid uuid; r jsonb;
begin
 if exists(select 1 from phase3150.playlists where name='Road stories 2') then raise exception 'RLS leaked another owner playlist';end if;
 -- Same operation UUID is valid independently for a different authenticated owner.
 r:=phase3150.create_playlist('15030000-0000-4000-8000-000000000001',
  '{"name":"Owner two independent key","description":null,"is_public":false}'::jsonb);
 pid:=(r->>'playlist_id')::uuid;
 if r->>'status'<>'acknowledged' or not exists(select 1 from phase3150.playlists where id=pid and owner_id=phase3150_auth.uid()) then
  raise exception 'cross-owner operation UUID was not isolated';end if;
 if (select count(*) from phase3150.operations where owner_id=phase3150_auth.uid()
   and operation_id='15030000-0000-4000-8000-000000000001')<>1 then
  raise exception 'owner-scoped operation ledger missing independent key';end if;
 begin
  perform phase3150.apply_operation('15030000-0000-4000-8000-000000000020',
   '15000000-0000-4000-8000-000000000001',1,'playlist.delete','{}'::jsonb);
  raise exception 'cross-owner mutation accepted';
 exception when others then if SQLSTATE<>'P1502' then raise;end if;end;
end $isolation$;

reset role;
do $privileges$
begin
 if has_function_privilege('anon','phase3150.create_playlist(uuid,jsonb)','EXECUTE') then raise exception 'anon can execute create';end if;
 if has_function_privilege('anon','phase3150.apply_operation(uuid,uuid,bigint,text,jsonb)','EXECUTE') then raise exception 'anon can execute mutation';end if;
end $privileges$;

rollback;
