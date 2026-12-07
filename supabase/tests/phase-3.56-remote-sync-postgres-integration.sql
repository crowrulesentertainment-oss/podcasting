-- Phase 3.56 — disposable PostgreSQL transaction integration.
-- CI-only synthetic schema. Never apply to a linked or hosted Supabase project.
\\set ON_ERROR_STOP on

begin;
create schema phase356;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase356.collections (
  id uuid primary key,
  owner_id uuid not null,
  name text not null check (length(name) between 1 and 120),
  revision integer not null default 0 check (revision >= 0),
  deleted_at timestamptz
);
create table phase356.items (
  collection_id uuid not null references phase356.collections(id) on delete cascade,
  show_id text not null check (length(show_id) between 1 and 160),
  position integer not null check (position >= 0),
  primary key (collection_id, show_id),
  unique (collection_id, position) deferrable initially deferred
);
create table phase356.operations (
  owner_id uuid not null,
  operation_id text not null check (length(operation_id) between 8 and 128),
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, operation_id)
);

alter table phase356.collections enable row level security;
alter table phase356.items enable row level security;
alter table phase356.operations enable row level security;
create policy collections_owner_select on phase356.collections for select to authenticated
  using (auth.uid() is not null and owner_id = (select auth.uid()));
create policy collections_owner_insert on phase356.collections for insert to authenticated
  with check (auth.uid() is not null and owner_id = (select auth.uid()));
create policy collections_owner_update on phase356.collections for update to authenticated
  using (auth.uid() is not null and owner_id = (select auth.uid()))
  with check (auth.uid() is not null and owner_id = (select auth.uid()));
create policy items_owner_all on phase356.items for all to authenticated
  using (exists (select 1 from phase356.collections c where c.id=collection_id and c.owner_id=(select auth.uid())))
  with check (exists (select 1 from phase356.collections c where c.id=collection_id and c.owner_id=(select auth.uid())));
create policy operations_owner_all on phase356.operations for all to authenticated
  using (auth.uid() is not null and owner_id=(select auth.uid()))
  with check (auth.uid() is not null and owner_id=(select auth.uid()));

grant usage on schema phase356 to authenticated;
grant select, insert, update on phase356.collections to authenticated;
grant select, insert, update, delete on phase356.items to authenticated;
grant select, insert on phase356.operations to authenticated;

create function phase356.apply_operation(
  p_collection_id uuid,
  p_operation_id text,
  p_expected_revision integer,
  p_action text,
  p_show_id text default null,
  p_position integer default null
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, phase356, auth
as $$
declare
  v_owner uuid := auth.uid();
  v_collection phase356.collections%rowtype;
  v_existing phase356.operations%rowtype;
  v_hash text;
  v_response jsonb;
  v_count integer;
begin
  if v_owner is null then raise exception 'unauthenticated' using errcode='28000'; end if;
  if p_collection_id is null or p_operation_id is null or length(p_operation_id) not between 8 and 128
     or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'invalid request' using errcode='22023';
  end if;
  if p_action is null or p_action not in ('item.add','item.remove','collection.delete')
     or (p_action in ('item.add','item.remove') and (p_show_id is null or length(p_show_id) not between 1 and 160))
     or (p_action='item.add' and (p_position is null or p_position < 0)) then
    raise exception 'invalid action payload' using errcode='22023';
  end if;

  -- Serialize retries of the same principal/operation across collections as well.
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || p_operation_id, 0));
  v_hash := md5(jsonb_build_object(
    'collectionId',p_collection_id,'expectedRevision',p_expected_revision,
    'action',p_action,'showId',p_show_id,'position',p_position
  )::text);

  select * into v_existing from phase356.operations
   where owner_id=v_owner and operation_id=p_operation_id;
  if found then
    if v_existing.request_hash <> v_hash then
      raise exception 'idempotency key reused with different request' using errcode='22023';
    end if;
    return v_existing.response;
  end if;

  select * into v_collection from phase356.collections
   where id=p_collection_id for update;
  if not found then raise exception 'collection not found or forbidden' using errcode='P0002'; end if;
  if v_collection.deleted_at is not null then raise exception 'collection deleted' using errcode='P0002'; end if;

  if v_collection.revision <> p_expected_revision then
    v_response := jsonb_build_object('status','conflict','collectionId',v_collection.id,'revision',v_collection.revision);
  else
    if p_action='item.add' then
      select count(*) into v_count from phase356.items where collection_id=p_collection_id;
      if p_position > v_count then raise exception 'invalid item position' using errcode='22023'; end if;
      update phase356.items set position=position+1
       where collection_id=p_collection_id and position >= p_position;
      insert into phase356.items(collection_id,show_id,position) values(p_collection_id,p_show_id,p_position);
    elsif p_action='item.remove' then
      delete from phase356.items where collection_id=p_collection_id and show_id=p_show_id;
      if not found then raise exception 'item not found' using errcode='P0002'; end if;
      with ranked as (
        select show_id,row_number() over(order by position)-1 as new_position
        from phase356.items where collection_id=p_collection_id
      )
      update phase356.items i set position=r.new_position
       from ranked r where i.collection_id=p_collection_id and i.show_id=r.show_id;
    elsif p_action='collection.delete' then
      update phase356.collections set deleted_at=clock_timestamp() where id=p_collection_id;
    end if;

    -- Test-only fault injection proves child writes, parent revision and ledger roll back together.
    if p_show_id='__phase356_force_rollback__' then
      raise exception 'injected failure after mutation' using errcode='P0356';
    end if;
    update phase356.collections set revision=revision+1
     where id=p_collection_id returning revision into v_collection.revision;
    v_response := jsonb_build_object('status','acknowledged','operationId',p_operation_id,'revision',v_collection.revision);
  end if;

  insert into phase356.operations(owner_id,operation_id,request_hash,response)
  values(v_owner,p_operation_id,v_hash,v_response);
  return v_response;
end;
$$;
grant execute on function phase356.apply_operation(uuid,text,integer,text,text,integer) to authenticated;

insert into phase356.collections(id,owner_id,name,revision) values
 ('35600000-0000-4000-8000-000000000001','35600000-0000-4000-8000-0000000000a1','Alice collection',1),
 ('35600000-0000-4000-8000-000000000002','35600000-0000-4000-8000-0000000000b2','Bob collection',1);
insert into phase356.items(collection_id,show_id,position) values
 ('35600000-0000-4000-8000-000000000001','show-a',0);

set local role authenticated;
select set_config('request.jwt.claim.sub','35600000-0000-4000-8000-0000000000a1',true);

do $$
declare v_result jsonb; v_count integer; v_revision integer;
begin
  select count(*) into v_count from phase356.collections;
  if v_count<>1 then raise exception 'Alice must only see her collection'; end if;

  v_result:=phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-add-0001',1,'item.add','show-b',1);
  if v_result->>'status'<>'acknowledged' or v_result->>'revision'<>'2' then raise exception 'unexpected add result %',v_result; end if;
  v_result:=phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-add-0001',1,'item.add','show-b',1);
  if v_result->>'revision'<>'2' then raise exception 'exact replay must return original acknowledgement'; end if;
  select count(*) into v_count from phase356.items where collection_id='35600000-0000-4000-8000-000000000001';
  if v_count<>2 then raise exception 'replay duplicated item'; end if;

  begin
    perform phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-add-0001',1,'item.add','show-c',2);
    raise exception 'changed idempotency payload unexpectedly accepted';
  exception when invalid_parameter_value then null;
  end;

  v_result:=phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-stale-001',1,'item.add','show-c',2);
  if v_result->>'status'<>'conflict' or v_result->>'revision'<>'2' then raise exception 'stale revision did not return conflict'; end if;

  select revision into v_revision from phase356.collections where id='35600000-0000-4000-8000-000000000001';
  begin
    perform phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-fail-0001',2,'item.add','__phase356_force_rollback__',2);
    raise exception 'fault injection unexpectedly committed';
  exception when sqlstate 'P0356' then null;
  end;
  select count(*) into v_count from phase356.items where collection_id='35600000-0000-4000-8000-000000000001' and show_id='__phase356_force_rollback__';
  if v_count<>0 then raise exception 'rollback left child row'; end if;
  if (select revision from phase356.collections where id='35600000-0000-4000-8000-000000000001')<>v_revision then raise exception 'rollback changed revision'; end if;
  if exists(select 1 from phase356.operations where operation_id='alice-fail-0001') then raise exception 'rollback left operation ledger row'; end if;

  begin
    perform phase356.apply_operation('35600000-0000-4000-8000-000000000002','alice-forged-001',1,'item.add','stolen',0);
    raise exception 'cross-owner access unexpectedly succeeded';
  exception when no_data_found then null;
  end;
  begin
    insert into phase356.collections(id,owner_id,name) values
      ('35600000-0000-4000-8000-000000000003','35600000-0000-4000-8000-0000000000b2','forged owner');
    raise exception 'forged owner insert unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  v_result:=phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-delete-001',2,'collection.delete');
  if v_result->>'status'<>'acknowledged' then raise exception 'delete was not acknowledged'; end if;
  begin
    perform phase356.apply_operation('35600000-0000-4000-8000-000000000001','alice-after-delete',3,'item.add','show-z',2);
    raise exception 'tombstoned collection accepted a mutation';
  exception when no_data_found then null;
  end;
end $$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','35600000-0000-4000-8000-0000000000b2',true);
do $$
declare v_count integer;
begin
  select count(*) into v_count from phase356.collections;
  if v_count<>1 then raise exception 'Bob must only see his collection'; end if;
  if exists(select 1 from phase356.items where show_id in ('show-a','show-b')) then raise exception 'Bob can see Alice child rows'; end if;
end $$;

rollback;
