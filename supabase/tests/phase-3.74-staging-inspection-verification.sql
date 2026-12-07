-- Phase 3.74 — disposable metadata, grants, RLS, and RPC privilege verification.
-- CI-only PostgreSQL fixture. Transaction is rolled back; never run against hosted projects.
\set ON_ERROR_STOP on
begin;

create schema phase374;
create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase374.podcast_shows (
  id uuid primary key,
  title text not null
);
create table phase374.listener_collections (
  id uuid primary key,
  owner_id uuid not null,
  name text not null
);
create table phase374.listener_collection_shows (
  collection_id uuid not null references phase374.listener_collections(id),
  show_id uuid not null references phase374.podcast_shows(id),
  primary key (collection_id, show_id)
);

insert into phase374.podcast_shows values
 ('74000000-0000-4000-8000-000000000001','Fixture show');
insert into phase374.listener_collections values
 ('74100000-0000-4000-8000-000000000001','74200000-0000-4000-8000-000000000001','Alice'),
 ('74100000-0000-4000-8000-000000000002','74200000-0000-4000-8000-000000000002','Bob');
insert into phase374.listener_collection_shows values
 ('74100000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000001');

alter table phase374.listener_collections enable row level security;
alter table phase374.listener_collection_shows enable row level security;
create policy listener_collections_owner on phase374.listener_collections
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select auth.uid()) is not null)
  with check (owner_id = (select auth.uid()) and (select auth.uid()) is not null);
create policy listener_collection_shows_owner on phase374.listener_collection_shows
  for all to authenticated
  using (exists (
    select 1 from phase374.listener_collections c
    where c.id = collection_id and c.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from phase374.listener_collections c
    where c.id = collection_id and c.owner_id = (select auth.uid())
  ));

revoke all on schema phase374 from public, anon;
grant usage on schema phase374 to authenticated;
grant select, insert, update, delete on phase374.listener_collections to authenticated;
grant select, insert, update, delete on phase374.listener_collection_shows to authenticated;

create function phase374.collection_sync_probe()
returns uuid language sql security invoker
set search_path = pg_catalog, phase374, auth
as $$ select auth.uid() $$;
revoke all on function phase374.collection_sync_probe() from public, anon;
grant execute on function phase374.collection_sync_probe() to authenticated;

-- Catalog discovery assertions: candidate relation, exact UUID key, and real FK.
do $$
declare v_type text; v_fk_count integer; v_pk_count integer;
begin
  select udt_name into v_type
  from information_schema.columns
  where table_schema='phase374' and table_name='podcast_shows' and column_name='id';
  if v_type <> 'uuid' then raise exception 'show catalog key type mismatch: %', v_type; end if;

  select count(*) into v_pk_count
  from pg_constraint
  where conrelid='phase374.podcast_shows'::regclass and contype='p';
  if v_pk_count <> 1 then raise exception 'show catalog primary key not discovered'; end if;

  select count(*) into v_fk_count
  from pg_constraint
  where conrelid='phase374.listener_collection_shows'::regclass
    and confrelid='phase374.podcast_shows'::regclass and contype='f';
  if v_fk_count <> 1 then raise exception 'collection show foreign key not discovered'; end if;
end $$;

-- RLS flags, policy ownership expressions, table grants, and routine grants.
do $$
begin
  if not (select relrowsecurity from pg_class where oid='phase374.listener_collections'::regclass) then
    raise exception 'parent RLS is not enabled';
  end if;
  if not (select relrowsecurity from pg_class where oid='phase374.listener_collection_shows'::regclass) then
    raise exception 'child RLS is not enabled';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='phase374' and tablename='listener_collections'
      and qual ilike '%auth.uid%' and with_check ilike '%auth.uid%'
  ) then raise exception 'owner policy does not bind USING and WITH CHECK to auth.uid()'; end if;
  if has_schema_privilege('anon','phase374','USAGE') then raise exception 'anon has schema usage'; end if;
  if has_table_privilege('anon','phase374.listener_collections','SELECT') then raise exception 'anon can select parent rows'; end if;
  if not has_table_privilege('authenticated','phase374.listener_collections','SELECT') then raise exception 'authenticated table grant missing'; end if;
  if has_function_privilege('anon','phase374.collection_sync_probe()','EXECUTE') then raise exception 'anon can execute RPC'; end if;
  if exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where p.oid='phase374.collection_sync_probe()'::regprocedure
      and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then raise exception 'PUBLIC can execute RPC'; end if;
  if not has_function_privilege('authenticated','phase374.collection_sync_probe()','EXECUTE') then raise exception 'authenticated RPC grant missing'; end if;
  if (select prosecdef from pg_proc where oid='phase374.collection_sync_probe()'::regprocedure) then
    raise exception 'probe unexpectedly uses SECURITY DEFINER';
  end if;
end $$;

-- Runtime two-user RLS isolation and owner-field spoof resistance.
set local role authenticated;
select set_config('request.jwt.claim.sub','74200000-0000-4000-8000-000000000001',true);
do $$
declare v_count integer; v_subject uuid;
begin
  select count(*) into v_count from phase374.listener_collections;
  if v_count <> 1 then raise exception 'Alice should see exactly one collection, got %',v_count; end if;
  select phase374.collection_sync_probe() into v_subject;
  if v_subject <> '74200000-0000-4000-8000-000000000001'::uuid then raise exception 'RPC invoker identity mismatch'; end if;
  begin
    insert into phase374.listener_collections(id,owner_id,name)
    values ('74100000-0000-4000-8000-000000000003','74200000-0000-4000-8000-000000000002','spoofed Bob');
    raise exception 'owner spoof unexpectedly succeeded';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','74200000-0000-4000-8000-000000000002',true);
do $$
declare v_count integer;
begin
  select count(*) into v_count from phase374.listener_collections;
  if v_count <> 1 then raise exception 'Bob should see exactly one collection, got %',v_count; end if;
  if exists (select 1 from phase374.listener_collection_shows) then
    raise exception 'Bob can see Alice child rows';
  end if;
end $$;

reset role;
rollback;
