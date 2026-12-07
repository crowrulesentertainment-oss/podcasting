-- Phase 3.95 — adversarial security regression cases.
-- Disposable PostgreSQL only. All objects and rows are rolled back.
-- Never execute against hosted Supabase or production.
\set ON_ERROR_STOP on
begin;
create schema phase395;
create or replace function auth.uid()
returns uuid language sql stable set search_path = pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table phase395.private_objects (id uuid primary key, owner_id uuid not null, object_path text not null, payload text not null);
insert into phase395.private_objects values
 ('39500000-0000-4000-8000-000000000001','39510000-0000-4000-8000-000000000001','39510000-0000-4000-8000-000000000001/a.mp3','alice'),
 ('39500000-0000-4000-8000-000000000002','39510000-0000-4000-8000-000000000002','39510000-0000-4000-8000-000000000002/b.mp3','bob');
alter table phase395.private_objects enable row level security;
create policy private_object_owner_all on phase395.private_objects for all to authenticated
 using (owner_id=(select auth.uid()) and split_part(object_path,'/',1)=(select auth.uid())::text)
 with check (owner_id=(select auth.uid()) and split_part(object_path,'/',1)=(select auth.uid())::text);
revoke all on schema phase395 from public, anon, authenticated;
grant usage on schema phase395 to anon, authenticated;
grant select,insert,update,delete on phase395.private_objects to authenticated;
set local role anon;
do $$
begin
  begin
    perform 1 from phase395.private_objects limit 1;
    raise exception 'anonymous role read private objects';
  exception when insufficient_privilege then
    raise notice 'PASS: anonymous role denied private-object access';
  end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','39510000-0000-4000-8000-000000000001',true);
do $$ declare n integer; changed integer;
begin
 select count(*) into n from phase395.private_objects;
 if n<>1 then raise exception 'Alice private-object visibility mismatch'; end if;
 begin
  insert into phase395.private_objects values ('39500000-0000-4000-8000-000000000003','39510000-0000-4000-8000-000000000002','39510000-0000-4000-8000-000000000002/forged.mp3','forged');
  raise exception 'cross-owner object insert unexpectedly succeeded';
 exception when insufficient_privilege then null; end;
 begin
  update phase395.private_objects set object_path='39510000-0000-4000-8000-000000000002/stolen.mp3' where id='39500000-0000-4000-8000-000000000001';
  raise exception 'owner changed object path to another user';
 exception when insufficient_privilege then null; end;
 update phase395.private_objects set payload='tampered' where id='39500000-0000-4000-8000-000000000002';
 get diagnostics changed=row_count;
 if changed<>0 then raise exception 'Alice modified Bob private object'; end if;
end $$;
reset role;
rollback;
