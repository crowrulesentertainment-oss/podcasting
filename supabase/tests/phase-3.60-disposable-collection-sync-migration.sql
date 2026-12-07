-- Phase 3.60 — disposable implementation and migration rollback rehearsal.
-- CI-only schema. Never apply to a linked or hosted Supabase project.
\set ON_ERROR_STOP on
begin;
create schema phase360;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase360.collections (
  id uuid primary key,
  owner_id uuid not null,
  name text not null check (name = btrim(name) and length(name) between 1 and 80),
  revision bigint not null default 1 check (revision > 0),
  deleted_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (owner_id,id)
);
create index collections_owner_updated_idx on phase360.collections(owner_id,updated_at desc);
create table phase360.collection_shows (
  collection_id uuid not null references phase360.collections(id) on delete cascade,
  show_id text not null check (length(show_id) between 1 and 160),
  position integer not null check (position >= 0),
  added_at timestamptz not null default clock_timestamp(),
  primary key(collection_id,show_id),
  unique(collection_id,position) deferrable initially deferred
);
create index collection_shows_collection_position_idx on phase360.collection_shows(collection_id,position);
create table phase360.collection_operations (
  owner_id uuid not null,
  operation_id uuid not null,
  collection_id uuid not null,
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(owner_id,operation_id)
);
create index collection_operations_created_idx on phase360.collection_operations(created_at);

alter table phase360.collections enable row level security;
alter table phase360.collection_shows enable row level security;
alter table phase360.collection_operations enable row level security;
create policy collections_owner_select on phase360.collections for select to authenticated
 using(owner_id=(select auth.uid()) and (select auth.uid()) is not null);
create policy collections_owner_insert on phase360.collections for insert to authenticated
 with check(owner_id=(select auth.uid()) and (select auth.uid()) is not null);
create policy collections_owner_update on phase360.collections for update to authenticated
 using(owner_id=(select auth.uid()) and (select auth.uid()) is not null)
 with check(owner_id=(select auth.uid()) and (select auth.uid()) is not null);
create policy shows_owner_all on phase360.collection_shows for all to authenticated
 using(exists(select 1 from phase360.collections c where c.id=collection_id and c.owner_id=(select auth.uid())))
 with check(exists(select 1 from phase360.collections c where c.id=collection_id and c.owner_id=(select auth.uid())));
create policy operations_owner_all on phase360.collection_operations for all to authenticated
 using(owner_id=(select auth.uid()) and (select auth.uid()) is not null)
 with check(owner_id=(select auth.uid()) and (select auth.uid()) is not null);

revoke all on schema phase360 from public,anon;
grant usage on schema phase360 to authenticated;
grant select,insert,update on phase360.collections to authenticated;
grant select,insert,update,delete on phase360.collection_shows to authenticated;
grant select,insert on phase360.collection_operations to authenticated;

create function phase360.apply_operation(
 p_collection_id uuid,p_operation_id uuid,p_expected_revision bigint,
 p_action text,p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase360,auth
as $$
declare
 v_owner uuid:=auth.uid();
 v_collection phase360.collections%rowtype;
 v_existing phase360.collection_operations%rowtype;
 v_hash text;
 v_response jsonb;
 v_show text;
 v_position integer;
 v_ids text[];
 v_count integer;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 if p_collection_id is null or p_operation_id is null or p_expected_revision is null or p_expected_revision<1
   or p_action is null or p_action not in ('item.add','item.remove','item.reorder','collection.rename','collection.delete')
   or jsonb_typeof(coalesce(p_payload,'{}'::jsonb))<>'object' then
   raise exception 'invalid request' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 v_hash:=md5(jsonb_build_object('collectionId',p_collection_id,'expectedRevision',p_expected_revision,'action',p_action,'payload',coalesce(p_payload,'{}'::jsonb))::text);
 select * into v_existing from phase360.collection_operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
   if v_existing.request_hash<>v_hash then raise exception 'idempotency key payload mismatch' using errcode='22023'; end if;
   return v_existing.response;
 end if;
 select * into v_collection from phase360.collections where id=p_collection_id for update;
 if not found or v_collection.deleted_at is not null then raise exception 'collection not found' using errcode='P0002'; end if;
 if v_collection.revision<>p_expected_revision then
   v_response:=jsonb_build_object('status','conflict','collectionId',p_collection_id,'revision',v_collection.revision,
    'shows',(select coalesce(jsonb_agg(jsonb_build_object('showId',show_id,'position',position) order by position),'[]'::jsonb) from phase360.collection_shows where collection_id=p_collection_id));
 else
   if p_action='item.add' then
     v_show:=p_payload->>'show_id';
     if v_show is null or length(v_show) not between 1 and 160 or (p_payload->>'position') !~ '^[0-9]+$' then
       raise exception 'invalid add payload' using errcode='22023';
     end if;
     if v_show is null or length(v_show) not between 1 and 160 or (p_payload->>'position') !~ '^[0-9]+$' then
     select count(*) into v_count from phase360.collection_shows where collection_id=p_collection_id;
     if v_position>v_count then raise exception 'position out of bounds' using errcode='22023'; end if;
     update phase360.collection_shows set position=position+1 where collection_id=p_collection_id and position>=v_position;
     insert into phase360.collection_shows(collection_id,show_id,position) values(p_collection_id,v_show,v_position);
   elsif p_action='item.remove' then
     v_show:=p_payload->>'show_id';
     delete from phase360.collection_shows where collection_id=p_collection_id and show_id=v_show;
     if not found then raise exception 'show not found' using errcode='P0002'; end if;
     with ordered as(select show_id,row_number() over(order by position)-1 new_position from phase360.collection_shows where collection_id=p_collection_id)
     update phase360.collection_shows s set position=o.new_position from ordered o where s.collection_id=p_collection_id and s.show_id=o.show_id;
   elsif p_action='item.reorder' then
     if jsonb_typeof(p_payload->'show_ids')<>'array' then raise exception 'invalid reorder payload' using errcode='22023'; end if;
     select array_agg(value) into v_ids from jsonb_array_elements_text(p_payload->'show_ids');
     select count(*) into v_count from phase360.collection_shows where collection_id=p_collection_id;
     if coalesce(array_length(v_ids,1),0)<>v_count or (select count(distinct u.show_id) from unnest(v_ids) as u(show_id))<>v_count
       or exists(select 1 from unnest(v_ids) as u(show_id) where not exists(select 1 from phase360.collection_shows s where s.collection_id=p_collection_id and s.show_id=u.show_id)) then
       raise exception 'reorder must contain every show exactly once' using errcode='22023';
     end if;
     set constraints all deferred;
     update phase360.collection_shows s set position=u.ordinality-1
       from unnest(v_ids) with ordinality u(show_id,ordinality)
       where s.collection_id=p_collection_id and s.show_id=u.show_id;
   elsif p_action='collection.rename' then
     if length(btrim(coalesce(p_payload->>'name',''))) not between 1 and 80 then raise exception 'invalid name' using errcode='22023'; end if;
     update phase360.collections set name=btrim(p_payload->>'name') where id=p_collection_id;
   elsif p_action='collection.delete' then
     update phase360.collections set deleted_at=clock_timestamp() where id=p_collection_id;
   end if;
   if p_payload->>'show_id'='__phase360_force_rollback__' then raise exception 'injected rollback' using errcode='P0360'; end if;
   update phase360.collections set revision=revision+1,updated_at=clock_timestamp() where id=p_collection_id returning revision into v_collection.revision;
   v_response:=jsonb_build_object('status','acknowledged','operationId',p_operation_id,'revision',v_collection.revision);
 end if;
 insert into phase360.collection_operations(owner_id,operation_id,collection_id,request_hash,response)
 values(v_owner,p_operation_id,p_collection_id,v_hash,v_response);
 return v_response;
end $$;
revoke all on function phase360.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase360.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

insert into phase360.collections(id,owner_id,name) values
 ('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-0000000000a1','Alice collection'),
 ('36000000-0000-4000-8000-000000000002','36000000-0000-4000-8000-0000000000b2','Bob collection');
insert into phase360.collection_shows(collection_id,show_id,position) values
 ('36000000-0000-4000-8000-000000000001','show-a',0),
 ('36000000-0000-4000-8000-000000000001','show-b',1);

-- Migration catalog assertions before exercising as authenticated.
do $$ begin
 if (select count(*) from pg_indexes where schemaname='phase360')<3 then raise exception 'expected collection indexes missing'; end if;
 if not (select relrowsecurity from pg_class where oid='phase360.collections'::regclass) then raise exception 'collection RLS missing'; end if;
 if has_table_privilege('anon','phase360.collections','SELECT') then raise exception 'anon unexpectedly has table access'; end if;
 if not has_function_privilege('authenticated','phase360.apply_operation(uuid,uuid,bigint,text,jsonb)','EXECUTE') then raise exception 'authenticated RPC grant missing'; end if;
 if has_function_privilege('anon','phase360.apply_operation(uuid,uuid,bigint,text,jsonb)','EXECUTE') then raise exception 'anon RPC grant unexpectedly present'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','36000000-0000-4000-8000-0000000000a1',true);
do $$
declare r jsonb; n integer; rev bigint;
begin
 select count(*) into n from phase360.collections;
 if n<>1 then raise exception 'Alice RLS collection isolation failed'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000101',1,'item.add','{"show_id":"show-c","position":1}');
 if r->>'status'<>'acknowledged' or r->>'revision'<>'2' then raise exception 'add failed: %',r; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000101',1,'item.add','{"show_id":"show-c","position":1}');
 if r->>'revision'<>'2' then raise exception 'replay acknowledgement mismatch'; end if;
 select count(*) into n from phase360.collection_shows where collection_id='36000000-0000-4000-8000-000000000001';
 if n<>3 then raise exception 'replay duplicated collection show'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000102',1,'item.add','{"show_id":"stale","position":3}');
 if r->>'status'<>'conflict' then raise exception 'stale revision did not conflict'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000103',2,'item.reorder','{"show_ids":["show-c","show-a","show-b"]}');
 if r->>'status'<>'acknowledged' then raise exception 'reorder failed'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000104',3,'collection.rename','{"name":"Alice favorites"}');
 if r->>'status'<>'acknowledged' then raise exception 'rename failed'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000108',4,'item.remove','{"show_id":"show-b"}');
 if r->>'status'<>'acknowledged' then raise exception 'remove failed'; end if;
 if (select count(*) from phase360.collection_shows where collection_id='36000000-0000-4000-8000-000000000001')<>2
   or (select max(position) from phase360.collection_shows where collection_id='36000000-0000-4000-8000-000000000001')<>1 then
   raise exception 'remove did not compact membership positions';
 end if;
 select revision into rev from phase360.collections where id='36000000-0000-4000-8000-000000000001';
 begin
   perform phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000105',5,'item.add','{"show_id":"__phase360_force_rollback__","position":2}');
   raise exception 'fault injection unexpectedly committed';
 exception when sqlstate 'P0360' then null; end;
 if exists(select 1 from phase360.collection_shows where show_id='__phase360_force_rollback__') then raise exception 'rollback retained child write'; end if;
 if (select revision from phase360.collections where id='36000000-0000-4000-8000-000000000001')<>rev then raise exception 'rollback changed revision'; end if;
 if exists(select 1 from phase360.collection_operations where operation_id='36000000-0000-4000-8000-000000000105') then raise exception 'rollback retained operation ledger'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000106',5,'collection.delete','{}');
 if r->>'status'<>'acknowledged' then raise exception 'tombstone failed'; end if;
 begin
   perform phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000107',6,'collection.rename','{"name":"resurrect"}');
   raise exception 'tombstone accepted write';
 exception when no_data_found then null; end;
 begin
   perform phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000101',1,'item.add','{"show_id":"different","position":1}');
   raise exception 'idempotency key payload mismatch accepted';
 exception when invalid_parameter_value then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','36000000-0000-4000-8000-0000000000b2',true);
do $$ declare n integer; begin
 select count(*) into n from phase360.collections;
 if n<>1 then raise exception 'Bob RLS isolation failed'; end if;
 if exists(select 1 from phase360.collection_shows where show_id in ('show-a','show-b','show-c')) then raise exception 'Bob can read Alice shows'; end if;
end $$;
rollback;
 then
       raise exception 'invalid add payload' using errcode='22023';
     end if;
     if v_show is null or length(v_show) not between 1 and 160 or (p_payload->>'position') !~ '^[0-9]+$' then
     select count(*) into v_count from phase360.collection_shows where collection_id=p_collection_id;
     if v_position>v_count then raise exception 'position out of bounds' using errcode='22023'; end if;
     update phase360.collection_shows set position=position+1 where collection_id=p_collection_id and position>=v_position;
     insert into phase360.collection_shows(collection_id,show_id,position) values(p_collection_id,v_show,v_position);
   elsif p_action='item.remove' then
     v_show:=p_payload->>'show_id';
     delete from phase360.collection_shows where collection_id=p_collection_id and show_id=v_show;
     if not found then raise exception 'show not found' using errcode='P0002'; end if;
     with ordered as(select show_id,row_number() over(order by position)-1 new_position from phase360.collection_shows where collection_id=p_collection_id)
     update phase360.collection_shows s set position=o.new_position from ordered o where s.collection_id=p_collection_id and s.show_id=o.show_id;
   elsif p_action='item.reorder' then
     if jsonb_typeof(p_payload->'show_ids')<>'array' then raise exception 'invalid reorder payload' using errcode='22023'; end if;
     select array_agg(value) into v_ids from jsonb_array_elements_text(p_payload->'show_ids');
     select count(*) into v_count from phase360.collection_shows where collection_id=p_collection_id;
     if coalesce(array_length(v_ids,1),0)<>v_count or (select count(distinct x) from unnest(v_ids) x)<>v_count
       or exists(select 1 from unnest(v_ids) x where not exists(select 1 from phase360.collection_shows s where s.collection_id=p_collection_id and s.show_id=x)) then
       raise exception 'reorder must contain every show exactly once' using errcode='22023';
     end if;
     set constraints all deferred;
     update phase360.collection_shows s set position=u.ordinality-1
       from unnest(v_ids) with ordinality u(show_id,ordinality)
       where s.collection_id=p_collection_id and s.show_id=u.show_id;
   elsif p_action='collection.rename' then
     if length(btrim(coalesce(p_payload->>'name',''))) not between 1 and 80 then raise exception 'invalid name' using errcode='22023'; end if;
     update phase360.collections set name=btrim(p_payload->>'name') where id=p_collection_id;
   elsif p_action='collection.delete' then
     update phase360.collections set deleted_at=clock_timestamp() where id=p_collection_id;
   end if;
   if p_payload->>'show_id'='__phase360_force_rollback__' then raise exception 'injected rollback' using errcode='P0360'; end if;
   update phase360.collections set revision=revision+1,updated_at=clock_timestamp() where id=p_collection_id returning revision into v_collection.revision;
   v_response:=jsonb_build_object('status','acknowledged','operationId',p_operation_id,'revision',v_collection.revision);
 end if;
 insert into phase360.collection_operations(owner_id,operation_id,collection_id,request_hash,response)
 values(v_owner,p_operation_id,p_collection_id,v_hash,v_response);
 return v_response;
end $$;
revoke all on function phase360.apply_operation(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function phase360.apply_operation(uuid,uuid,bigint,text,jsonb) to authenticated;

insert into phase360.collections(id,owner_id,name) values
 ('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-0000000000a1','Alice collection'),
 ('36000000-0000-4000-8000-000000000002','36000000-0000-4000-8000-0000000000b2','Bob collection');
insert into phase360.collection_shows(collection_id,show_id,position) values
 ('36000000-0000-4000-8000-000000000001','show-a',0),
 ('36000000-0000-4000-8000-000000000001','show-b',1);

-- Migration catalog assertions before exercising as authenticated.
do $$ begin
 if (select count(*) from pg_indexes where schemaname='phase360')<3 then raise exception 'expected collection indexes missing'; end if;
 if not (select relrowsecurity from pg_class where oid='phase360.collections'::regclass) then raise exception 'collection RLS missing'; end if;
 if has_table_privilege('anon','phase360.collections','SELECT') then raise exception 'anon unexpectedly has table access'; end if;
 if not has_function_privilege('authenticated','phase360.apply_operation(uuid,uuid,bigint,text,jsonb)','EXECUTE') then raise exception 'authenticated RPC grant missing'; end if;
 if has_function_privilege('anon','phase360.apply_operation(uuid,uuid,bigint,text,jsonb)','EXECUTE') then raise exception 'anon RPC grant unexpectedly present'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','36000000-0000-4000-8000-0000000000a1',true);
do $$
declare r jsonb; n integer; rev bigint;
begin
 select count(*) into n from phase360.collections;
 if n<>1 then raise exception 'Alice RLS collection isolation failed'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000101',1,'item.add','{"show_id":"show-c","position":1}');
 if r->>'status'<>'acknowledged' or r->>'revision'<>'2' then raise exception 'add failed: %',r; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000101',1,'item.add','{"show_id":"show-c","position":1}');
 if r->>'revision'<>'2' then raise exception 'replay acknowledgement mismatch'; end if;
 select count(*) into n from phase360.collection_shows where collection_id='36000000-0000-4000-8000-000000000001';
 if n<>3 then raise exception 'replay duplicated collection show'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000102',1,'item.add','{"show_id":"stale","position":3}');
 if r->>'status'<>'conflict' then raise exception 'stale revision did not conflict'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000103',2,'item.reorder','{"show_ids":["show-c","show-a","show-b"]}');
 if r->>'status'<>'acknowledged' then raise exception 'reorder failed'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000104',3,'collection.rename','{"name":"Alice favorites"}');
 if r->>'status'<>'acknowledged' then raise exception 'rename failed'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000108',4,'item.remove','{"show_id":"show-b"}');
 if r->>'status'<>'acknowledged' then raise exception 'remove failed'; end if;
 if (select count(*) from phase360.collection_shows where collection_id='36000000-0000-4000-8000-000000000001')<>2
   or (select max(position) from phase360.collection_shows where collection_id='36000000-0000-4000-8000-000000000001')<>1 then
   raise exception 'remove did not compact membership positions';
 end if;
 select revision into rev from phase360.collections where id='36000000-0000-4000-8000-000000000001';
 begin
   perform phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000105',5,'item.add','{"show_id":"__phase360_force_rollback__","position":2}');
   raise exception 'fault injection unexpectedly committed';
 exception when sqlstate 'P0360' then null; end;
 if exists(select 1 from phase360.collection_shows where show_id='__phase360_force_rollback__') then raise exception 'rollback retained child write'; end if;
 if (select revision from phase360.collections where id='36000000-0000-4000-8000-000000000001')<>rev then raise exception 'rollback changed revision'; end if;
 if exists(select 1 from phase360.collection_operations where operation_id='36000000-0000-4000-8000-000000000105') then raise exception 'rollback retained operation ledger'; end if;
 r:=phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000106',5,'collection.delete','{}');
 if r->>'status'<>'acknowledged' then raise exception 'tombstone failed'; end if;
 begin
   perform phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000107',6,'collection.rename','{"name":"resurrect"}');
   raise exception 'tombstone accepted write';
 exception when no_data_found then null; end;
 begin
   perform phase360.apply_operation('36000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000101',1,'item.add','{"show_id":"different","position":1}');
   raise exception 'idempotency key payload mismatch accepted';
 exception when invalid_parameter_value then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','36000000-0000-4000-8000-0000000000b2',true);
do $$ declare n integer; begin
 select count(*) into n from phase360.collections;
 if n<>1 then raise exception 'Bob RLS isolation failed'; end if;
 if exists(select 1 from phase360.collection_shows where show_id in ('show-a','show-b','show-c')) then raise exception 'Bob can read Alice shows'; end if;
end $$;
rollback;
