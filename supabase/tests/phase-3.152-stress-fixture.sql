-- Phase 3.152: disposable PostgreSQL stress/recovery engine.
-- Synthetic-only fixture. Never apply to hosted Supabase.
\set ON_ERROR_STOP on
create schema phase3152;
create schema phase3152_auth;
revoke all on schema phase3152_auth from public,anon;
grant usage on schema phase3152_auth to authenticated;
create function phase3152_auth.uid() returns uuid language sql stable
set search_path=pg_catalog
as $f$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
revoke all on function phase3152_auth.uid() from public,anon;
grant execute on function phase3152_auth.uid() to authenticated;
create table phase3152.playlists(
 id uuid primary key,owner_id uuid not null,revision bigint not null default 1 check(revision>0)
);
create table phase3152.operations(
 owner_id uuid not null,operation_id uuid not null,request jsonb not null,response jsonb not null,
 primary key(owner_id,operation_id)
);
alter table phase3152.playlists enable row level security;
alter table phase3152.operations enable row level security;
create policy playlist_owner on phase3152.playlists for all to authenticated
 using(owner_id=(select phase3152_auth.uid()) and (select phase3152_auth.uid()) is not null)
 with check(owner_id=(select phase3152_auth.uid()) and (select phase3152_auth.uid()) is not null);
create policy operation_owner on phase3152.operations for all to authenticated
 using(owner_id=(select phase3152_auth.uid()) and (select phase3152_auth.uid()) is not null)
 with check(owner_id=(select phase3152_auth.uid()) and (select phase3152_auth.uid()) is not null);
revoke all on schema phase3152 from public,anon;
grant usage on schema phase3152 to authenticated;
grant select,update on phase3152.playlists to authenticated;
grant select,insert on phase3152.operations to authenticated;

create function phase3152.apply_operation(p_operation_id uuid,p_playlist_id uuid,p_expected_revision bigint)
returns jsonb language plpgsql security invoker
set search_path=pg_catalog,phase3152,phase3152_auth
as $$
declare v_owner uuid:=phase3152_auth.uid();v_prior phase3152.operations%rowtype;
 v_playlist phase3152.playlists%rowtype;v_request jsonb;v_response jsonb;
begin
 if v_owner is null then raise exception 'unauthenticated' using errcode='28000';end if;
 if p_operation_id is null or p_playlist_id is null or p_expected_revision is null or p_expected_revision<1 then
  raise exception 'invalid_request' using errcode='22023';end if;
 v_request:=jsonb_build_object('playlist_id',p_playlist_id,'expected_revision',p_expected_revision);
 perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_operation_id::text,0));
 select * into v_prior from phase3152.operations where owner_id=v_owner and operation_id=p_operation_id;
 if found then
  if v_prior.request<>v_request then raise exception 'idempotency_key_reused' using errcode='22023';end if;
  return v_prior.response;
 end if;
 select * into v_playlist from phase3152.playlists where id=p_playlist_id and owner_id=v_owner for update;
 if not found then raise exception 'forbidden_or_not_found' using errcode='P1502';end if;
 if v_playlist.revision<>p_expected_revision then
  return jsonb_build_object('status','conflict','playlist_id',p_playlist_id,'revision',v_playlist.revision);
 end if;
 update phase3152.playlists set revision=revision+1 where id=p_playlist_id returning * into v_playlist;
 v_response:=jsonb_build_object('status','acknowledged','operation_id',p_operation_id,
  'playlist_id',p_playlist_id,'revision',v_playlist.revision);
 insert into phase3152.operations(owner_id,operation_id,request,response)
 values(v_owner,p_operation_id,v_request,v_response);
 return v_response;
end $$;
revoke all on function phase3152.apply_operation(uuid,uuid,bigint) from public,anon;
grant execute on function phase3152.apply_operation(uuid,uuid,bigint) to authenticated;

insert into phase3152.playlists(id,owner_id,revision) values
 ('15210000-0000-4000-8000-000000000001','15200000-0000-4000-8000-000000000001',1);
