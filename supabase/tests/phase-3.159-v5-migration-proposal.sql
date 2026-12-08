-- Phase 3.159 — disposable migration rehearsal for the verified v5 playlist schema.
-- Synthetic PostgreSQL only. NEVER apply this file to hosted Supabase.
\set ON_ERROR_STOP on
begin;

create schema phase3159;
create schema phase3159_private;
create schema phase3159_auth;
revoke all on schema phase3159_private,phase3159_auth from public,anon;
grant usage on schema phase3159 to authenticated,anon;
grant usage on schema phase3159_private,phase3159_auth to authenticated;

create function phase3159_auth.uid() returns uuid
language sql stable set search_path=pg_catalog
as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
revoke all on function phase3159_auth.uid() from public,anon;
grant execute on function phase3159_auth.uid() to authenticated;

-- Reproduce only the relevant existing v5 table shape and policies.
create table phase3159.cr_podcast_playlists_v5(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 name text not null,
 description text,
 is_public boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table phase3159.cr_podcast_playlist_items_v5(
 playlist_id uuid not null references phase3159.cr_podcast_playlists_v5(id) on delete cascade,
 episode_id uuid not null,
 position integer not null default 0,
 added_at timestamptz not null default now(),
 primary key(playlist_id,episode_id)
);
alter table phase3159.cr_podcast_playlists_v5 enable row level security;
alter table phase3159.cr_podcast_playlist_items_v5 enable row level security;
create policy v5_playlists_own on phase3159.cr_podcast_playlists_v5 for all to authenticated
 using(user_id=(select phase3159_auth.uid())) with check(user_id=(select phase3159_auth.uid()));
create policy v5_playlists_read on phase3159.cr_podcast_playlists_v5 for select to anon,authenticated
 using(is_public is true);
create policy v5_items_own on phase3159.cr_podcast_playlist_items_v5 for all to authenticated
 using(exists(select 1 from phase3159.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select phase3159_auth.uid())))
 with check(exists(select 1 from phase3159.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select phase3159_auth.uid())));
create policy v5_items_read on phase3159.cr_podcast_playlist_items_v5 for select to anon,authenticated
 using(exists(select 1 from phase3159.cr_podcast_playlists_v5 p where p.id=playlist_id and p.is_public is true));
grant select,insert,update,delete,references,trigger,truncate on phase3159.cr_podcast_playlists_v5,phase3159.cr_podcast_playlist_items_v5 to anon,authenticated;

-- Seed synthetic legacy rows BEFORE the proposed additive migration.
insert into phase3159.cr_podcast_playlists_v5(id,user_id,name,description,is_public)
values('15910000-0000-4000-8000-000000000001','15900000-0000-4000-8000-000000000001','Legacy public','Keep this text',true),
      ('15910000-0000-4000-8000-000000000002','15900000-0000-4000-8000-000000000001','Legacy private',null,false);
insert into phase3159.cr_podcast_playlist_items_v5(playlist_id,episode_id,position)
values('15910000-0000-4000-8000-000000000001','15920000-0000-4000-8000-000000000001',0),
      ('15910000-0000-4000-8000-000000000001','15920000-0000-4000-8000-000000000002',1);

-- Proposed additive migration. No existing row is rewritten or re-keyed.
alter table phase3159.cr_podcast_playlists_v5
 add column revision bigint not null default 1,
 add column deleted_at timestamptz,
 add constraint cr_podcast_playlists_v5_revision_positive check(revision>0);

create table phase3159_private.cr_podcast_playlist_operations(
 user_id uuid not null,
 operation_id uuid not null,
 playlist_id uuid,
 request jsonb not null,
 response jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(user_id,operation_id),
 constraint cr_podcast_playlist_operations_request_object check(jsonb_typeof(request)='object'),
 constraint cr_podcast_playlist_operations_response_object check(jsonb_typeof(response)='object')
);
alter table phase3159_private.cr_podcast_playlist_operations enable row level security;
create policy playlist_operations_owner on phase3159_private.cr_podcast_playlist_operations
 for all to authenticated
 using(user_id=(select phase3159_auth.uid()) and (select phase3159_auth.uid()) is not null)
 with check(user_id=(select phase3159_auth.uid()) and (select phase3159_auth.uid()) is not null);
grant select,insert on phase3159_private.cr_podcast_playlist_operations to authenticated;

-- The private ledger schema is intentionally not granted to anon and is not
-- represented as part of the exposed public Data API.
revoke all on schema phase3159_private from anon,public;
grant usage on schema phase3159_private to authenticated;

-- Proposed privilege reduction: keep anonymous public reads, remove anonymous DML.
-- This is a candidate only; production compatibility review/approval is required.
revoke insert,update,delete,references,trigger,truncate
 on phase3159.cr_podcast_playlists_v5,phase3159.cr_podcast_playlist_items_v5 from anon;
grant select on phase3159.cr_podcast_playlists_v5,phase3159.cr_podcast_playlist_items_v5 to anon;

-- Proposed policies prevent direct API reads/writes of tombstoned rows.
drop policy v5_playlists_own on phase3159.cr_podcast_playlists_v5;
create policy v5_playlists_own on phase3159.cr_podcast_playlists_v5 for all to authenticated
 using(user_id=(select phase3159_auth.uid()) and deleted_at is null)
 with check(user_id=(select phase3159_auth.uid()) and deleted_at is null);
drop policy v5_playlists_read on phase3159.cr_podcast_playlists_v5;
create policy v5_playlists_read on phase3159.cr_podcast_playlists_v5 for select to anon,authenticated
 using(is_public is true and deleted_at is null);

-- Membership policies inherit the parent tombstone state.
drop policy v5_items_own on phase3159.cr_podcast_playlist_items_v5;
create policy v5_items_own on phase3159.cr_podcast_playlist_items_v5 for all to authenticated
 using(exists(select 1 from phase3159.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select phase3159_auth.uid()) and p.deleted_at is null))
 with check(exists(select 1 from phase3159.cr_podcast_playlists_v5 p where p.id=playlist_id and p.user_id=(select phase3159_auth.uid()) and p.deleted_at is null));
drop policy v5_items_read on phase3159.cr_podcast_playlist_items_v5;
create policy v5_items_read on phase3159.cr_podcast_playlist_items_v5 for select to anon,authenticated
 using(exists(select 1 from phase3159.cr_podcast_playlists_v5 p where p.id=playlist_id and p.is_public is true and p.deleted_at is null));

-- Preserve UUIDs, metadata, membership and order. Revisions backfill to 1.
do $verify$
begin
 if (select count(*) from phase3159.cr_podcast_playlists_v5)<>2 then raise exception 'legacy playlist rows lost';end if;
 if (select count(*) from phase3159.cr_podcast_playlist_items_v5)<>2 then raise exception 'legacy memberships lost';end if;
 if exists(select 1 from phase3159.cr_podcast_playlists_v5 where revision<>1 or deleted_at is not null) then raise exception 'legacy revision/tombstone defaults wrong';end if;
 if not exists(select 1 from phase3159.cr_podcast_playlists_v5 where id='15910000-0000-4000-8000-000000000001' and name='Legacy public' and description='Keep this text' and is_public) then raise exception 'legacy parent data changed';end if;
 if not exists(select 1 from phase3159.cr_podcast_playlist_items_v5 where playlist_id='15910000-0000-4000-8000-000000000001' and episode_id='15920000-0000-4000-8000-000000000002' and position=1) then raise exception 'legacy ordering changed';end if;
 if not exists(select 1 from pg_constraint where conrelid='phase3159.cr_podcast_playlist_items_v5'::regclass and contype='f' and confdeltype='c') then raise exception 'playlist cascade changed';end if;
 if has_table_privilege('anon','phase3159.cr_podcast_playlists_v5','INSERT') or has_table_privilege('anon','phase3159.cr_podcast_playlist_items_v5','DELETE') then raise exception 'anon DML still granted';end if;
 if not has_table_privilege('anon','phase3159.cr_podcast_playlists_v5','SELECT') then raise exception 'public playlist read removed';end if;
 if has_table_privilege('anon','phase3159_private.cr_podcast_playlist_operations','SELECT') then raise exception 'anon can read private operation ledger';end if;
end $verify$;

-- Authenticated owner can read only their own operation records; owner B cannot.
set role authenticated;
select set_config('request.jwt.claim.sub','15900000-0000-4000-8000-000000000001',false);
insert into phase3159_private.cr_podcast_playlist_operations(user_id,operation_id,playlist_id,request,response)
values('15900000-0000-4000-8000-000000000001','15930000-0000-4000-8000-000000000001',
 '15910000-0000-4000-8000-000000000001','{"action":"test"}','{"status":"acknowledged"}');
do $owner$
begin
 if (select count(*) from phase3159_private.cr_podcast_playlist_operations)<>1 then raise exception 'owner cannot read own operation record';end if;
end $owner$;
select set_config('request.jwt.claim.sub','15900000-0000-4000-8000-000000000002',false);
do $isolation$
begin
 if (select count(*) from phase3159_private.cr_podcast_playlist_operations)<>0 then raise exception 'operation ledger leaked across owners';end if;
end $isolation$;
reset role;

-- Tombstoning hides a playlist and its items without deleting membership rows.
update phase3159.cr_podcast_playlists_v5 set deleted_at=clock_timestamp(),revision=revision+1
where id='15910000-0000-4000-8000-000000000001';
do $tombstone$
begin
 if (select count(*) from phase3159.cr_podcast_playlist_items_v5 where playlist_id='15910000-0000-4000-8000-000000000001')<>2 then raise exception 'tombstone physically removed memberships';end if;
end $tombstone$;

rollback;
