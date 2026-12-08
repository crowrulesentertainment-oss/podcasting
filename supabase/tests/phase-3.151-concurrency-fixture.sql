-- Phase 3.151: isolated multi-session transaction and rollback fixture.
-- CI-only synthetic schema. Never apply to hosted Supabase.
\set ON_ERROR_STOP on
create schema phase3151;
create schema phase3151_auth;
revoke all on schema phase3151_auth from public,anon;
grant usage on schema phase3151_auth to authenticated;
create function phase3151_auth.uid() returns uuid language sql stable
set search_path=pg_catalog
as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
revoke all on function phase3151_auth.uid() from public,anon;
grant execute on function phase3151_auth.uid() to authenticated;

create table phase3151.playlists(
 id uuid primary key,owner_id uuid not null,revision bigint not null default 1 check(revision>0)
);
create table phase3151.operations(
 owner_id uuid not null,operation_id uuid not null,request jsonb not null,response jsonb not null,
 primary key(owner_id,operation_id)
);
alter table phase3151.playlists enable row level security;
alter table phase3151.operations enable row level security;
create policy playlist_owner on phase3151.playlists for all to authenticated
 using(owner_id=(select phase3151_auth.uid()) and (select phase3151_auth.uid()) is not null)
 with check(owner_id=(select phase3151_auth.uid()) and (select phase3151_auth.uid()) is not null);
create policy operation_owner on phase3151.operations for all to authenticated
 using(owner_id=(select phase3151_auth.uid()) and (select phase3151_auth.uid()) is not null)
 with check(owner_id=(select phase3151_auth.uid()) and (select phase3151_auth.uid()) is not null);
revoke all on schema phase3151 from public,anon;
grant usage on schema phase3151 to authenticated;
grant select,update on phase3151.playlists to authenticated;
grant select,insert on phase3151.operations to authenticated;

create function phase3151.apply_operation(
 p_operation_id uuid,p_playlist_id uuid,p_expected_revision bigint,p_fail_after_update boolean default false
) returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3151,phase3151_auth
as $$
declare
 v_owner uuid:=phase3151_auth.uid();v_prior phase3151.operations%rowtype;
 v_playlist phase3151.playlists%rowtype;v_request jsonb;v_response jsonb;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000';end if;
 if p_operation_id is null or p_playlist_id is null or p_expected_revision is null or p_expected_revision<1 then
  raise exception 'invalid_request' using errcode='22023';end if;
 v_request:=jsonb_build_object('playlist_id',p_playlist_id,'expected_revision',p_expected_revision);
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 select * into v_prior from phase3151.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_request then raise exception 'idempotency_key_reused' using errcode='22023';end if;
  perform pg_sleep(0.35);
  return v_prior.response;
 end if;
 select * into v_playlist from phase3151.playlists where id=p_playlist_id and owner_id=v_owner for update;
 if not found then raise exception 'forbidden_or_not_found' using errcode='P1502';end if;
 -- Hold the row lock long enough for the second CI session to contend.
 perform pg_sleep(0.35);
 if v_playlist.revision<>p_expected_revision then
  return jsonb_build_object('status','conflict','playlist_id',p_playlist_id,'revision',v_playlist.revision);
 end if;
 update phase3151.playlists set revision=revision+1 where id=p_playlist_id returning * into v_playlist;
 if p_fail_after_update then raise exception 'injected_failure_after_revision_update' using errcode='P1510';end if;
 v_response:=jsonb_build_object('status','acknowledged','operation_id',p_operation_id,
  'playlist_id',p_playlist_id,'revision',v_playlist.revision);
 insert into phase3151.operations(owner_id,operation_id,request,response)
 values(v_owner,p_operation_id,v_request,v_response);
 return v_response;
end $$;
revoke all on function phase3151.apply_operation(uuid,uuid,bigint,boolean) from public,anon;
grant execute on function phase3151.apply_operation(uuid,uuid,bigint,boolean) to authenticated;

insert into phase3151.playlists(id,owner_id,revision) values
 ('15110000-0000-4000-8000-000000000001','15100000-0000-4000-8000-000000000001',1),
 ('15110000-0000-4000-8000-000000000002','15100000-0000-4000-8000-000000000002',1);

-- A failed function statement must roll back its revision write and ledger insert.
set role authenticated;
select set_config('request.jwt.claim.sub','15100000-0000-4000-8000-000000000001',false);
do $rollback$
begin
 begin
  perform phase3151.apply_operation('15120000-0000-4000-8000-000000000001',
   '15110000-0000-4000-8000-000000000001',1,true);
  raise exception 'failure injection did not fire';
 exception when others then
  if SQLSTATE<>'P1510' then raise;end if;
 end;
 if (select revision from phase3151.playlists where id='15110000-0000-4000-8000-000000000001')<>1 then
  raise exception 'revision survived failed statement';end if;
 if exists(select 1 from phase3151.operations where operation_id='15120000-0000-4000-8000-000000000001') then
  raise exception 'idempotency ledger survived failed statement';end if;
end $rollback$;
reset role;

do $privileges$
begin
 if has_function_privilege('anon','phase3151.apply_operation(uuid,uuid,bigint,boolean)','EXECUTE') then
  raise exception 'anon can execute concurrency function';end if;
end $privileges$;
