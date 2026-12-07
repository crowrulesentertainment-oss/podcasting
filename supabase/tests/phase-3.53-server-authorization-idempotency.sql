-- Phase 3.53 — disposable PostgreSQL authorization/idempotency simulation.
-- CI-only fixture. Never apply to a linked or hosted Supabase project.
\set ON_ERROR_STOP on

begin;

create schema phase353;
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table phase353.collections (
  id uuid primary key,
  owner_id uuid not null,
  name text not null,
  revision integer not null default 0 check (revision >= 0),
  deleted_at timestamptz
);
create table phase353.items (
  collection_id uuid not null references phase353.collections(id),
  show_id text not null,
  position integer not null check (position >= 0),
  primary key (collection_id, show_id)
);
create table phase353.operations (
  owner_id uuid not null,
  operation_id text not null,
  request_hash text not null,
  response jsonb not null,
  primary key (owner_id, operation_id)
);

alter table phase353.collections enable row level security;
alter table phase353.items enable row level security;
alter table phase353.operations enable row level security;

create policy collection_owner_select on phase353.collections
  for select to authenticated using (auth.uid() is not null and owner_id = (select auth.uid()));
create policy collection_owner_insert on phase353.collections
  for insert to authenticated with check (auth.uid() is not null and owner_id = (select auth.uid()));
create policy collection_owner_update on phase353.collections
  for update to authenticated using (auth.uid() is not null and owner_id = (select auth.uid()))
  with check (auth.uid() is not null and owner_id = (select auth.uid()));

create policy item_owner_all on phase353.items
  for all to authenticated
  using (exists (select 1 from phase353.collections c where c.id = collection_id and c.owner_id = (select auth.uid())))
  with check (exists (select 1 from phase353.collections c where c.id = collection_id and c.owner_id = (select auth.uid())));

create policy operation_owner_all on phase353.operations
  for all to authenticated using (auth.uid() is not null and owner_id = (select auth.uid()))
  with check (auth.uid() is not null and owner_id = (select auth.uid()));

grant usage on schema phase353 to authenticated;
grant select, insert, update on phase353.collections to authenticated;
grant select, insert, update, delete on phase353.items to authenticated;
grant select, insert on phase353.operations to authenticated;

create or replace function phase353.apply_operation(
  p_collection_id uuid,
  p_operation_id text,
  p_expected_revision integer,
  p_action text,
  p_show_id text default null,
  p_position integer default null
)
returns jsonb
language plpgsql
set search_path = pg_catalog, phase353, auth
as $$
declare
  v_owner uuid := auth.uid();
  v_collection phase353.collections%rowtype;
  v_existing phase353.operations%rowtype;
  v_hash text;
  v_response jsonb;
begin
  if v_owner is null then raise exception 'unauthenticated' using errcode = '28000'; end if;
  if p_operation_id is null or length(p_operation_id) not between 8 and 128 then
    raise exception 'invalid operation id' using errcode = '22023';
  end if;
  v_hash := md5(concat_ws('|',p_collection_id::text,p_expected_revision::text,p_action,coalesce(p_show_id,''),coalesce(p_position::text,'')));

  select * into v_existing from phase353.operations
  where owner_id=v_owner and operation_id=p_operation_id;
  if found then
    if v_existing.request_hash <> v_hash then
      raise exception 'idempotency key reused with different request' using errcode = '22023';
    end if;
    return v_existing.response;
  end if;

  select * into v_collection from phase353.collections
  where id=p_collection_id for update;
  if not found then raise exception 'collection not found or forbidden' using errcode = 'P0002'; end if;
  if v_collection.deleted_at is not null then
    raise exception 'collection deleted' using errcode = 'P0002';
  end if;
  if v_collection.revision <> p_expected_revision then
    v_response := jsonb_build_object('status','conflict','revision',v_collection.revision);
  else
    if p_action = 'item.add' then
      insert into phase353.items(collection_id,show_id,position)
      values (p_collection_id,p_show_id,p_position)
      on conflict (collection_id,show_id) do update set position=excluded.position;
    elsif p_action = 'collection.delete' then
      update phase353.collections set deleted_at=clock_timestamp() where id=p_collection_id;
    elsif p_action = 'test.fail_after_item' then
      insert into phase353.items(collection_id,show_id,position)
      values (p_collection_id,p_show_id,p_position);
      raise exception 'simulated failure after child write' using errcode='P0001';
    else
      raise exception 'unsupported action' using errcode='22023';
    end if;
    update phase353.collections set revision=revision+1 where id=p_collection_id returning revision into v_collection.revision;
    v_response := jsonb_build_object('status','acknowledged','operationId',p_operation_id,'revision',v_collection.revision);
  end if;
  insert into phase353.operations(owner_id,operation_id,request_hash,response)
  values(v_owner,p_operation_id,v_hash,v_response);
  return v_response;
end;
$$;
grant execute on function phase353.apply_operation(uuid,text,integer,text,text,integer) to authenticated;

insert into phase353.collections(id,owner_id,name,revision) values
 ('35300000-0000-4000-8000-000000000001','35300000-0000-4000-8000-0000000000a1','Alice collection',0),
 ('35300000-0000-4000-8000-000000000002','35300000-0000-4000-8000-0000000000b2','Bob collection',0);

-- Alice: own row visibility, forged-owner insert rejection, idempotency, stale revision, rollback.
set local role authenticated;
select set_config('request.jwt.claim.sub','35300000-0000-4000-8000-0000000000a1',true);

do $$
declare v_count integer; v_response jsonb; v_revision integer;
begin
  select count(*) into v_count from phase353.collections;
  if v_count <> 1 then raise exception 'FAIL: Alice must see exactly her own collection'; end if;

  begin
    insert into phase353.collections(id,owner_id,name)
    values ('35300000-0000-4000-8000-000000000003','35300000-0000-4000-8000-0000000000b2','forged');
    raise exception 'FAIL: forged owner insert unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  v_response := phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-op-0001',0,'item.add','show-1',0);
  if v_response->>'status' <> 'acknowledged' or v_response->>'revision' <> '1' then
    raise exception 'FAIL: expected revision 1 acknowledgement, got %',v_response;
  end if;
  v_response := phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-op-0001',0,'item.add','show-1',0);
  if v_response->>'revision' <> '1' then raise exception 'FAIL: replay must return original acknowledgement'; end if;
  select count(*) into v_count from phase353.items where collection_id='35300000-0000-4000-8000-000000000001';
  if v_count <> 1 then raise exception 'FAIL: replay duplicated item'; end if;

  begin
    perform phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-op-0001',0,'item.add','show-other',1);
    raise exception 'FAIL: idempotency key reuse with different payload succeeded';
  exception when invalid_parameter_value then null;
  end;

  v_response := phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-op-stale',0,'item.add','show-2',1);
  if v_response->>'status' <> 'conflict' or v_response->>'revision' <> '1' then
    raise exception 'FAIL: stale revision must return conflict snapshot';
  end if;

  select revision into v_revision from phase353.collections where id='35300000-0000-4000-8000-000000000001';
  begin
    perform phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-op-fail',1,'test.fail_after_item','rollback-show',2);
    raise exception 'FAIL: simulated failure did not raise';
  exception when sqlstate 'P0001' then null;
  end;
  select count(*) into v_count from phase353.items where collection_id='35300000-0000-4000-8000-000000000001' and show_id='rollback-show';
  if v_count <> 0 then raise exception 'FAIL: failed transaction left a child row'; end if;
  select revision into v_count from phase353.collections where id='35300000-0000-4000-8000-000000000001';
  if v_count <> v_revision then raise exception 'FAIL: failed transaction changed parent revision'; end if;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','35300000-0000-4000-8000-0000000000b2',true);

do $$
declare v_count integer;
begin
  select count(*) into v_count from phase353.collections;
  if v_count <> 1 then raise exception 'FAIL: Bob must see exactly his own collection'; end if;
  begin
    perform phase353.apply_operation('35300000-0000-4000-8000-000000000001','bob-forged-op',0,'item.add','stolen',0);
    raise exception 'FAIL: Bob accessed Alice collection';
  exception when no_data_found then null;
  end;
  if exists (select 1 from phase353.items where show_id='show-1') then
    raise exception 'FAIL: Bob can see Alice child item';
  end if;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','35300000-0000-4000-8000-0000000000a1',true);

do $$
declare v_response jsonb; v_count integer;
begin
  v_response := phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-delete-01',1,'collection.delete');
  if v_response->>'revision' <> '2' then raise exception 'FAIL: delete should increment revision'; end if;
  begin
    perform phase353.apply_operation('35300000-0000-4000-8000-000000000001','alice-stale-after-delete',2,'item.add','stale-after-delete',3);
    raise exception 'FAIL: stale edit to tombstoned collection succeeded';
  exception when no_data_found then null;
  end;
  insert into phase353.collections(id,owner_id,name)
  values ('35300000-0000-4000-8000-000000000004','35300000-0000-4000-8000-0000000000a1','Restored copy');
  select count(*) into v_count from phase353.collections where name='Restored copy';
  if v_count <> 1 then raise exception 'FAIL: restore must create a fresh collection'; end if;
end $$;

reset role;
rollback;
