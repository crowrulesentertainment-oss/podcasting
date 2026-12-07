-- Phase 3.81 — disposable two-user RLS acceptance harness.
-- CI-only PostgreSQL fixture. All objects and synthetic rows are rolled back.
-- Never run this file against a hosted or production Supabase project.
\set ON_ERROR_STOP on
begin;

create schema phase381;
create or replace function auth.uid()
returns uuid language sql stable
set search_path = pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase381.listener_collections (
  id uuid primary key,
  owner_id uuid not null,
  name text not null
);
create table phase381.listener_collection_shows (
  collection_id uuid not null references phase381.listener_collections(id) on delete cascade,
  show_id uuid not null,
  primary key(collection_id, show_id)
);
create table phase381.admin_directory (
  user_id uuid primary key,
  active boolean not null default false
);
create table phase381.admin_events (
  id uuid primary key,
  detail text not null
);

insert into phase381.listener_collections values
 ('38100000-0000-4000-8000-000000000001','38200000-0000-4000-8000-000000000001','Alice private collection'),
 ('38100000-0000-4000-8000-000000000002','38200000-0000-4000-8000-000000000002','Bob private collection');
insert into phase381.listener_collection_shows values
 ('38100000-0000-4000-8000-000000000001','38300000-0000-4000-8000-000000000001'),
 ('38100000-0000-4000-8000-000000000002','38300000-0000-4000-8000-000000000002');
insert into phase381.admin_directory values
 ('38200000-0000-4000-8000-000000000003',true),
 ('38200000-0000-4000-8000-000000000002',false);
insert into phase381.admin_events values
 ('38400000-0000-4000-8000-000000000001','Synthetic admin-only event');

alter table phase381.listener_collections enable row level security;
alter table phase381.listener_collection_shows enable row level security;
alter table phase381.admin_directory enable row level security;
alter table phase381.admin_events enable row level security;

create policy collections_owner_all on phase381.listener_collections
 for all to authenticated
 using (owner_id = (select auth.uid()) and (select auth.uid()) is not null)
 with check (owner_id = (select auth.uid()) and (select auth.uid()) is not null);

create policy collection_shows_parent_owner on phase381.listener_collection_shows
 for all to authenticated
 using (exists (
   select 1 from phase381.listener_collections c
   where c.id = collection_id and c.owner_id = (select auth.uid())
 ))
 with check (exists (
   select 1 from phase381.listener_collections c
   where c.id = collection_id and c.owner_id = (select auth.uid())
 ));

create policy admin_directory_self_read on phase381.admin_directory
 for select to authenticated using (user_id = (select auth.uid()));

create policy admin_events_active_admin_read on phase381.admin_events
 for select to authenticated using (exists (
   select 1 from phase381.admin_directory a
   where a.user_id = (select auth.uid()) and a.active
 ));

revoke all on schema phase381 from public, anon;
grant usage on schema phase381 to authenticated;
grant select, insert, update, delete on phase381.listener_collections to authenticated;
grant select, insert, update, delete on phase381.listener_collection_shows to authenticated;
grant select on phase381.admin_directory, phase381.admin_events to authenticated;

-- Alice: own row visible; Bob's row invisible; owner spoof and ownership transfer fail.
set local role authenticated;
select set_config('request.jwt.claim.sub','38200000-0000-4000-8000-000000000001',true);
do $$
declare n integer; changed integer;
begin
 select count(*) into n from phase381.listener_collections;
 if n <> 1 then raise exception 'Alice expected 1 collection, got %',n; end if;
 select count(*) into n from phase381.listener_collection_shows;
 if n <> 1 then raise exception 'Alice expected 1 child row, got %',n; end if;

 begin
  insert into phase381.listener_collections(id,owner_id,name)
  values ('38100000-0000-4000-8000-000000000003','38200000-0000-4000-8000-000000000002','forged Bob');
  raise exception 'forged-owner insert unexpectedly succeeded';
 exception when insufficient_privilege then null; end;

 update phase381.listener_collections
 set owner_id='38200000-0000-4000-8000-000000000002'
 where id='38100000-0000-4000-8000-000000000001';
 get diagnostics changed = row_count;
 if changed <> 0 then raise exception 'owner transfer unexpectedly changed a row'; end if;

 update phase381.listener_collections set name='Alice updated'
 where id='38100000-0000-4000-8000-000000000001';
 get diagnostics changed = row_count;
 if changed <> 1 then raise exception 'Alice could not update own row'; end if;

 update phase381.listener_collections set name='hacked'
 where id='38100000-0000-4000-8000-000000000002';
 get diagnostics changed = row_count;
 if changed <> 0 then raise exception 'Alice updated Bob row'; end if;

 delete from phase381.listener_collections
 where id='38100000-0000-4000-8000-000000000002';
 get diagnostics changed = row_count;
 if changed <> 0 then raise exception 'Alice deleted Bob row'; end if;

 begin
  insert into phase381.listener_collection_shows(collection_id,show_id)
  values ('38100000-0000-4000-8000-000000000002','38300000-0000-4000-8000-000000000099');
  raise exception 'cross-owner child insert unexpectedly succeeded';
 exception when insufficient_privilege then null; end;

 select count(*) into n from phase381.admin_events;
 if n <> 0 then raise exception 'non-admin Alice read admin events'; end if;
end $$;

-- Bob sees only Bob's collection and child; no cross-user update or delete.
select set_config('request.jwt.claim.sub','38200000-0000-4000-8000-000000000002',true);
do $$
declare n integer; changed integer;
begin
 select count(*) into n from phase381.listener_collections;
 if n <> 1 then raise exception 'Bob expected 1 collection, got %',n; end if;
 if exists (select 1 from phase381.listener_collection_shows
            where collection_id='38100000-0000-4000-8000-000000000001') then
   raise exception 'Bob read Alice child row';
 end if;
 update phase381.listener_collections set name='Bob hacked Alice'
 where id='38100000-0000-4000-8000-000000000001';
 get diagnostics changed = row_count;
 if changed <> 0 then raise exception 'Bob updated Alice row'; end if;
 delete from phase381.listener_collections
 where id='38100000-0000-4000-8000-000000000001';
 get diagnostics changed = row_count;
 if changed <> 0 then raise exception 'Bob deleted Alice row'; end if;
 select count(*) into n from phase381.admin_events;
 if n <> 0 then raise exception 'inactive/non-admin Bob read admin events'; end if;
end $$;

-- Active admin can read admin events; admin access is not inferred from UI state.
select set_config('request.jwt.claim.sub','38200000-0000-4000-8000-000000000003',true);
do $$
declare n integer;
begin
 select count(*) into n from phase381.admin_events;
 if n <> 1 then raise exception 'active admin expected one admin event, got %',n; end if;
end $$;

reset role;
rollback;
