-- Phase 3.115 — synthetic-only candidate schema and transactional RPC contract.
-- Disposable PostgreSQL CI only. NEVER apply this fixture to hosted Supabase.
-- Set -v phase3115_stress_mode=1 to retain the fixture for multi-session stress tests.
\set ON_ERROR_STOP on
\if :{?phase3115_stress_mode}
\else
begin;
\endif
create schema phase3115;
create schema phase3115_auth;
revoke all on schema phase3115_auth from public,anon;
grant usage on schema phase3115_auth to authenticated;
create function phase3115_auth.uid() returns uuid language sql stable set search_path=pg_catalog
as $function$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $function$;
revoke all on function phase3115_auth.uid() from public,anon;
grant execute on function phase3115_auth.uid() to authenticated;

create table phase3115.podcasts(
 id uuid primary key, creator_id uuid not null, title text not null,
 status text not null check(status in ('draft','published'))
);
create table phase3115.collections(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 80),
 revision bigint not null default 1 check(revision>0),
 deleted_at timestamptz, created_at timestamptz not null default now()
);
create table phase3115.collection_shows(
 collection_id uuid not null references phase3115.collections(id) on delete cascade,
 show_id uuid not null references phase3115.podcasts(id) on delete restrict,
 position integer not null check(position>=0),
 primary key(collection_id,show_id),
 unique(collection_id,position) deferrable initially deferred
);
create table phase3115.operations(
 owner_id uuid not null, operation_id uuid not null, collection_id uuid not null,
 request jsonb not null, response jsonb not null,
 created_at timestamptz not null default now(),
 primary key(owner_id,operation_id)
);

alter table phase3115.podcasts enable row level security;
alter table phase3115.collections enable row level security;
alter table phase3115.collection_shows enable row level security;
alter table phase3115.operations enable row level security;
create policy catalog_read on phase3115.podcasts for select to authenticated
 using(status='published' or creator_id=(select phase3115_auth.uid()));
create policy collection_owner on phase3115.collections for all to authenticated
 using(owner_id=(select phase3115_auth.uid()) and (select phase3115_auth.uid()) is not null)
 with check(owner_id=(select phase3115_auth.uid()) and (select phase3115_auth.uid()) is not null);
create policy collection_shows_owner on phase3115.collection_shows for all to authenticated
 using(exists(select 1 from phase3115.collections c where c.id=collection_id and c.owner_id=(select phase3115_auth.uid())))
 with check(exists(select 1 from phase3115.collections c where c.id=collection_id and c.owner_id=(select phase3115_auth.uid()))
 and exists(select 1 from phase3115.podcasts p where p.id=show_id and p.status='published'));
create policy operation_owner on phase3115.operations for all to authenticated
 using(owner_id=(select phase3115_auth.uid()) and (select phase3115_auth.uid()) is not null)
 with check(owner_id=(select phase3115_auth.uid()) and (select phase3115_auth.uid()) is not null);

revoke all on schema phase3115 from public,anon;
grant usage on schema phase3115 to authenticated;
grant select on phase3115.podcasts to authenticated;
grant select,insert,update on phase3115.collections to authenticated;
grant select,insert,update,delete on phase3115.collection_shows to authenticated;
grant select,insert on phase3115.operations to authenticated;

create function phase3115.apply_operation(
 p_collection_id uuid,p_operation_id uuid,p_expected_revision bigint,
 p_action text,p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3115,phase3115_auth
as $$
declare
 v_owner uuid:=phase3115_auth.uid(); v_collection phase3115.collections%rowtype;
 v_old phase3115.operations%rowtype; v_request jsonb; v_result jsonb;
 v_show uuid; v_position integer; v_count integer; v_ids uuid[];
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if p_collection_id is null or p_operation_id is null or p_expected_revision is null or p_expected_revision<1
 or p_action is null or p_action not in ('item.add','item.remove','item.reorder','collection.rename','collection.delete')
 or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4096 then
 raise exception 'invalid request' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_request:=jsonb_build_object('collection',p_collection_id,'revision',p_expected_revision,'action',p_action,'payload',p_payload);
 select * into v_old from phase3115.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_old.request<>v_request then raise exception 'idempotency payload mismatch' using errcode='22023'; end if;
  return v_old.response;
 end if;
 select * into v_collection from phase3115.collections where id=p_collection_id for update;
 if not found or v_collection.deleted_at is not null then raise exception 'collection unavailable' using errcode='P0002'; end if;
 if v_collection.owner_id<>v_owner then raise exception 'collection unavailable' using errcode='P0002'; end if;
 if v_collection.revision<>p_expected_revision then
  v_result:=jsonb_build_object('status','conflict','revision',v_collection.revision,
   'shows',(select coalesce(jsonb_agg(jsonb_build_object('showId',show_id,'position',position) order by position),'[]'::jsonb) from phase3115.collection_shows where collection_id=p_collection_id));
 else
  if p_action='item.add' then
   if (select count(*) from jsonb_object_keys(p_payload))<>2 or not (p_payload ?& array['show_id','position'])
    or jsonb_typeof(p_payload->'show_id')<>'string' or jsonb_typeof(p_payload->'position')<>'number' then
    raise exception 'invalid item payload' using errcode='22023'; end if;
   begin v_show:=(p_payload->>'show_id')::uuid; v_position:=(p_payload->>'position')::integer; exception when others then raise exception 'invalid item' using errcode='22023'; end;
   if v_position<0 or v_position>500 or not exists(select 1 from phase3115.podcasts where id=v_show and status='published') then raise exception 'published show or position invalid' using errcode='22023'; end if;
   select count(*) into v_count from phase3115.collection_shows where collection_id=p_collection_id;
   if v_count>=500 or v_position>v_count then raise exception 'position out of range' using errcode='22023'; end if;
   update phase3115.collection_shows set position=position+1 where collection_id=p_collection_id and position>=v_position;
   insert into phase3115.collection_shows values(p_collection_id,v_show,v_position);
  elsif p_action='item.remove' then
   if (select count(*) from jsonb_object_keys(p_payload))<>1 or not (p_payload ? 'show_id')
    or jsonb_typeof(p_payload->'show_id')<>'string' then
    raise exception 'invalid remove payload' using errcode='22023'; end if;
   begin v_show:=(p_payload->>'show_id')::uuid; exception when others then raise exception 'invalid show id' using errcode='22023'; end;
   delete from phase3115.collection_shows where collection_id=p_collection_id and show_id=v_show;
   if not found then raise exception 'show not found' using errcode='P0002'; end if;
   with ordered as(select show_id,row_number() over(order by position)-1 pos from phase3115.collection_shows where collection_id=p_collection_id)
   update phase3115.collection_shows s set position=o.pos from ordered o where s.collection_id=p_collection_id and s.show_id=o.show_id;
  elsif p_action='item.reorder' then
   if (select count(*) from jsonb_object_keys(p_payload))<>1 or not (p_payload ? 'show_ids')
    or jsonb_typeof(p_payload->'show_ids')<>'array'
    or jsonb_array_length(p_payload->'show_ids')>500 then raise exception 'invalid show list' using errcode='22023'; end if;
   begin select array_agg(value::uuid) into v_ids from jsonb_array_elements_text(p_payload->'show_ids'); exception when others then raise exception 'invalid show list' using errcode='22023'; end;
   select count(*) into v_count from phase3115.collection_shows where collection_id=p_collection_id;
   if coalesce(array_length(v_ids,1),0)<>v_count or (select count(distinct x) from unnest(v_ids) x)<>v_count
   or exists(select 1 from unnest(v_ids) x where not exists(select 1 from phase3115.collection_shows s where s.collection_id=p_collection_id and s.show_id=x)) then
   raise exception 'reorder must include every show exactly once' using errcode='22023'; end if;
   set constraints all deferred;
   update phase3115.collection_shows s set position=u.ord-1 from unnest(v_ids) with ordinality u(show_id,ord)
   where s.collection_id=p_collection_id and s.show_id=u.show_id;
  elsif p_action='collection.rename' then
   if (select count(*) from jsonb_object_keys(p_payload))<>1 or not (p_payload ? 'name')
    or jsonb_typeof(p_payload->'name')<>'string' then
    raise exception 'invalid rename payload' using errcode='22023'; end if;
   if length(btrim(coalesce(p_payload->>'name',''))) not between 1 and 80 then raise exception 'invalid name' using errcode='22023'; end if;
   update phase3115.collections set name=btrim(p_payload->>'name') where id=p_collection_id;
  elsif p_action='collection.delete' then
   if (select count(*) from jsonb_object_keys(p_payload))<>0 then raise exception 'invalid delete payload' using errcode='22023'; end if;
   update phase3115.collections set deleted_at=clock_timestamp() where id=p_collection_id;
  end if;
  update phase3115.collections set revision=revision+1 where id=p_collection_id returning revision into v_collection.revision;
  v_result:=jsonb_build_object('status','acknowledged','revision',v_collection.revision,'operationId',p_operation_id);
 end if;
 insert into phase3115.operations(owner_id,operation_id,collection_id,request,response)
 values(v_owner,p_operation_id,p_collection_id,v_request,v_result);
 return v_result;
end $$;
revoke all on function phase3115.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase3115.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

-- Stable client-facing envelope. Raw SQL messages/details never cross this boundary.
create function phase3115.apply_operation_api(
 p_collection_id uuid,p_operation_id uuid,p_expected_revision bigint,
 p_action text,p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3115,phase3115_auth
as $api$
declare
 v_result jsonb; v_state text;
begin
 begin
  v_result:=phase3115.apply_operation(p_collection_id,p_operation_id,p_expected_revision,p_action,p_payload);
 exception when others then
  get stacked diagnostics v_state = returned_sqlstate;
  return jsonb_build_object('ok',false,'error',
   case v_state
    when '28000' then jsonb_build_object('code','UNAUTHENTICATED','retryable',false)
    when '42501' then jsonb_build_object('code','FORBIDDEN','retryable',false)
    when '22023' then jsonb_build_object('code','INVALID_ARGUMENT','retryable',false)
    when 'P0002' then jsonb_build_object('code','RESOURCE_NOT_FOUND','retryable',false)
    when '23505' then jsonb_build_object('code','ALREADY_EXISTS','retryable',false)
    when '23503' then jsonb_build_object('code','INVALID_REFERENCE','retryable',false)
    when '40001' then jsonb_build_object('code','RETRYABLE_CONFLICT','retryable',true)
    when '40P01' then jsonb_build_object('code','RETRYABLE_DATABASE','retryable',true)
    when '55P03' then jsonb_build_object('code','RETRYABLE_BUSY','retryable',true)
    when '57014' then jsonb_build_object('code','RETRYABLE_CANCELLED','retryable',true)
    else jsonb_build_object('code','INTERNAL_ERROR','retryable',true)
   end);
 end;
 if v_result->>'status'='acknowledged' then
  return jsonb_build_object('ok',true,'outcome','acknowledged',
   'operationId',v_result->'operationId','revision',v_result->'revision');
 elsif v_result->>'status'='conflict' then
  return jsonb_build_object('ok',true,'outcome','conflict',
   'revision',v_result->'revision','shows',coalesce(v_result->'shows','[]'::jsonb));
 end if;
 return jsonb_build_object('ok',false,'error',jsonb_build_object('code','INTERNAL_ERROR','retryable',true));
end
$api$;
revoke all on function phase3115.apply_operation_api(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase3115.apply_operation_api(uuid,uuid,bigint,text,jsonb) to authenticated;


insert into phase3115.podcasts values
 ('11510000-0000-4000-8000-000000000001','11520000-0000-4000-8000-000000000002','Published A','published'),
 ('11510000-0000-4000-8000-000000000002','11520000-0000-4000-8000-000000000002','Published B','published'),
 ('11510000-0000-4000-8000-000000000003','11520000-0000-4000-8000-000000000002','Draft','draft');
insert into phase3115.collections(id,owner_id,name) values
 ('11530000-0000-4000-8000-000000000001','11520000-0000-4000-8000-000000000001','Alice'),
 ('11530000-0000-4000-8000-000000000002','11520000-0000-4000-8000-000000000002','Bob');
\if :{?phase3115_stress_mode}
\else
set local role authenticated;
select set_config('request.jwt.claim.sub','11520000-0000-4000-8000-000000000001',true);
do $phase115$
declare r jsonb; n integer;
begin
 r:=phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000001',1,'item.add','{"show_id":"11510000-0000-4000-8000-000000000001","position":0}');
 if r->>'status'<>'acknowledged' or (r->>'revision')::int<>2 then raise exception 'add failed'; end if;
 r:=phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000001',1,'item.add','{"show_id":"11510000-0000-4000-8000-000000000001","position":0}');
 if r->>'status'<>'acknowledged' then raise exception 'idempotent retry failed'; end if;
 r:=phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000002',1,'item.add','{"show_id":"11510000-0000-4000-8000-000000000002","position":1}');
 if r->>'status'<>'conflict' then raise exception 'stale revision not rejected'; end if;
 if (select count(*) from phase3115.collection_shows where collection_id='11530000-0000-4000-8000-000000000001')<>1 then raise exception 'duplicate write'; end if;
 if exists(select 1 from phase3115.collections where id='11530000-0000-4000-8000-000000000002') then raise exception 'cross-account RLS leak'; end if;
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000003',2,'item.add','{"show_id":"11510000-0000-4000-8000-000000000003","position":1}');
  raise exception 'draft show was accepted';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000002','11540000-0000-4000-8000-000000000004',1,'item.add','{"show_id":"11510000-0000-4000-8000-000000000001","position":0}');
  raise exception 'cross-owner write was accepted';
 exception when sqlstate 'P0002' then null; end;
end $phase115$;
do $phase117$ begin

 -- Reject NULL control fields; SQL three-valued logic must not turn them into a no-op mutation.
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000010',null,'item.add','{"show_id":"11510000-0000-4000-8000-000000000002","position":1}');
  raise exception 'NULL expected revision was accepted' using errcode='P0001';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000011',2,null,'{}');
  raise exception 'NULL action was accepted' using errcode='P0001';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000012',2,'item.add','{"show_id":"11510000-0000-4000-8000-000000000002","position":1,"unexpected":true}');
  raise exception 'unknown payload key was accepted' using errcode='P0001';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000013',2,'item.add',jsonb_build_object('padding',repeat('x',5000)));
  raise exception 'oversized payload was accepted' using errcode='P0001';
 exception when sqlstate '22023' then null; end;
 begin
  perform phase3115.apply_operation('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000014',2,'collection.delete','{"extra":1}');
  raise exception 'delete payload fields were accepted' using errcode='P0001';
 exception when sqlstate '22023' then null; end;
end $phase117$;
do $phase118$
declare r jsonb;
begin
 r:=phase3115.apply_operation_api('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000030',2,'item.add','{"show_id":"11510000-0000-4000-8000-000000000002","position":1}');
 if r->>'ok'<>'true' or r->>'outcome'<>'acknowledged' or r->>'operationId'<>'"11540000-0000-4000-8000-000000000030"' then raise exception 'API acknowledgement envelope invalid: %',r; end if;
 r:=phase3115.apply_operation_api('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000031',2,'item.add','{"show_id":"11510000-0000-4000-8000-000000000001","position":0}');
 if r->>'ok'<>'true' or r->>'outcome'<>'conflict' or r->>'revision'<>'3' then raise exception 'API conflict envelope invalid: %',r; end if;
 r:=phase3115.apply_operation_api('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000032',3,'invalid.action','{}');
 if r#>>'{error,code}'<>'INVALID_ARGUMENT' or r#>>'{error,retryable}'<>'false' then raise exception 'API validation envelope invalid: %',r; end if;
 r:=phase3115.apply_operation_api('11530000-0000-4000-8000-000000000099','11540000-0000-4000-8000-000000000033',1,'collection.delete','{}');
 if r#>>'{error,code}'<>'RESOURCE_NOT_FOUND' then raise exception 'API not-found envelope invalid: %',r; end if;
 r:=phase3115.apply_operation_api('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000034',3,'item.add','{"show_id":"11510000-0000-4000-8000-000000000002","position":1}');
 if r#>>'{error,code}'<>'ALREADY_EXISTS' then raise exception 'API duplicate envelope invalid: %',r; end if;
 perform set_config('request.jwt.claim.sub','',true);
 r:=phase3115.apply_operation_api('11530000-0000-4000-8000-000000000001','11540000-0000-4000-8000-000000000035',3,'collection.delete','{}');
 if r#>>'{error,code}'<>'UNAUTHENTICATED' then raise exception 'API unauthenticated envelope invalid: %',r; end if;
end $phase118$;
reset role;
\endif
\if :{?phase3115_stress_mode}
\else
rollback;
\endif
