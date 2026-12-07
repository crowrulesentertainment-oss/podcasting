-- Phase 3.83 — Storage, Realtime row visibility, and RPC authorization.
-- Synthetic CI-only PostgreSQL fixture. Never run against hosted/production Supabase.
\set ON_ERROR_STOP on
begin;
create schema phase383;
create or replace function auth.uid()
returns uuid language sql stable set search_path = pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase383.storage_objects (
 id uuid primary key, bucket_id text not null, name text not null, metadata jsonb not null default '{}'::jsonb
);
create table phase383.realtime_events (
 id uuid primary key, owner_id uuid not null, payload text not null
);
create table phase383.private_records (
 owner_id uuid primary key, secret text not null
);
insert into phase383.storage_objects values
 ('38310000-0000-4000-8000-000000000001','private-podcast-media',
  '38320000-0000-4000-8000-000000000001/episode-a.mp3','{}'),
 ('38310000-0000-4000-8000-000000000002','private-podcast-media',
  '38320000-0000-4000-8000-000000000002/episode-b.mp3','{}'),
 ('38310000-0000-4000-8000-000000000003','public-artwork',
  '38320000-0000-4000-8000-000000000002/cover.png','{}');
insert into phase383.realtime_events values
 ('38330000-0000-4000-8000-000000000001','38320000-0000-4000-8000-000000000001','alice event'),
 ('38330000-0000-4000-8000-000000000002','38320000-0000-4000-8000-000000000002','bob event');
insert into phase383.private_records values
 ('38320000-0000-4000-8000-000000000001','alice secret'),
 ('38320000-0000-4000-8000-000000000002','bob secret');

alter table phase383.storage_objects enable row level security;
alter table phase383.realtime_events enable row level security;
alter table phase383.private_records enable row level security;

create policy storage_owner_read on phase383.storage_objects for select to authenticated
 using (bucket_id='private-podcast-media'
  and split_part(name,'/',1)=(select auth.uid())::text);
create policy storage_owner_insert on phase383.storage_objects for insert to authenticated
 with check (bucket_id='private-podcast-media'
  and split_part(name,'/',1)=(select auth.uid())::text);
create policy storage_owner_update on phase383.storage_objects for update to authenticated
 using (bucket_id='private-podcast-media'
  and split_part(name,'/',1)=(select auth.uid())::text)
 with check (bucket_id='private-podcast-media'
  and split_part(name,'/',1)=(select auth.uid())::text);
create policy storage_owner_delete on phase383.storage_objects for delete to authenticated
 using (bucket_id='private-podcast-media'
  and split_part(name,'/',1)=(select auth.uid())::text);

create policy realtime_event_owner_read on phase383.realtime_events for select to authenticated
 using (owner_id=(select auth.uid()));
create policy private_record_owner_read on phase383.private_records for select to authenticated
 using (owner_id=(select auth.uid()));

create function phase383.get_my_private_record(p_user_id uuid)
returns text language plpgsql security invoker
set search_path = phase383, pg_catalog
as $$
begin
 if p_user_id is distinct from auth.uid() then
  raise insufficient_privilege using message='RPC may only read the caller private record';
 end if;
 return (select secret from phase383.private_records where owner_id=auth.uid());
end
$$;
revoke all on function phase383.get_my_private_record(uuid) from public, anon;
grant execute on function phase383.get_my_private_record(uuid) to authenticated;

revoke all on schema phase383 from public, anon, authenticated;
grant usage on schema phase383 to anon, authenticated;
grant select on phase383.storage_objects,phase383.realtime_events,phase383.private_records to anon,authenticated;
grant insert,update,delete on phase383.storage_objects to authenticated;

set local role anon;
do $$
begin
 if exists(select 1 from phase383.storage_objects where bucket_id='private-podcast-media') then
  raise exception 'anonymous role read private storage objects';
 end if;
 if exists(select 1 from phase383.realtime_events) then
  raise exception 'anonymous role read authenticated realtime events';
 end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','38320000-0000-4000-8000-000000000001',true);
do $$
declare n integer; changed integer; secret_value text;
begin
 select count(*) into n from phase383.storage_objects where bucket_id='private-podcast-media';
 if n<>1 then raise exception 'Alice should see exactly her private media object, got %',n; end if;
 if exists(select 1 from phase383.storage_objects where name like '38320000-0000-4000-8000-000000000002/%') then
  raise exception 'Alice read Bob private storage object'; end if;
 update phase383.storage_objects set metadata='{"checked":true}'::jsonb
  where id='38310000-0000-4000-8000-000000000001';
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Alice could not update own storage metadata'; end if;
 update phase383.storage_objects set metadata='{"stolen":true}'::jsonb
  where id='38310000-0000-4000-8000-000000000002';
 get diagnostics changed=row_count;
 if changed<>0 then raise exception 'Alice updated Bob storage object'; end if;
 begin
  insert into phase383.storage_objects values
   ('38310000-0000-4000-8000-000000000004','private-podcast-media',
    '38320000-0000-4000-8000-000000000002/forged.mp3','{}');
  raise exception 'Alice uploaded into Bob storage folder';
 exception when insufficient_privilege then null; end;
 select count(*) into n from phase383.realtime_events;
 if n<>1 then raise exception 'Realtime SELECT policy should expose only Alice event, got %',n; end if;
 select phase383.get_my_private_record('38320000-0000-4000-8000-000000000001') into secret_value;
 if secret_value<>'alice secret' then raise exception 'RPC did not return Alice own record'; end if;
 begin
  perform phase383.get_my_private_record('38320000-0000-4000-8000-000000000002');
  raise exception 'RPC allowed caller to request Bob private record';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','38320000-0000-4000-8000-000000000002',true);
do $$
declare secret_value text; n integer;
begin
 select phase383.get_my_private_record('38320000-0000-4000-8000-000000000002') into secret_value;
 if secret_value<>'bob secret' then raise exception 'Bob could not read own private record'; end if;
 select count(*) into n from phase383.storage_objects where bucket_id='private-podcast-media';
 if n<>1 then raise exception 'Bob should see exactly his own media object, got %',n; end if;
end $$;
reset role;
rollback;
