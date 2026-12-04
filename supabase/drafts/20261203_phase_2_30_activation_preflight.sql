-- Phase 2.30 — read-only production activation preflight.
-- Run only after the reviewed Phase 2.26–2.29 draft migrations have been
-- deployed to an isolated candidate environment. This file performs no DDL/DML.
\set ON_ERROR_STOP on
do $phase230$
declare
  v_name text;
  v_oid oid;
  v_proc record;
  v_table text;
begin
  if to_regnamespace('private') is null then
    raise exception 'READINESS BLOCKED: private schema is missing.';
  end if;

  foreach v_table in array array[
    'private.cr_podcast_workspace_roles',
    'private.cr_podcast_workspace_role_events',
    'private.cr_podcast_workspace_invitations',
    'private.cr_podcast_workspace_membership_events'
  ] loop
    if to_regclass(v_table) is null then
      raise exception 'READINESS BLOCKED: required table % is missing.',v_table;
    end if;
    if not (select c.relrowsecurity from pg_class c where c.oid=to_regclass(v_table)) then
      raise exception 'READINESS BLOCKED: RLS is not enabled on %.',v_table;
    end if;
    if has_table_privilege('anon',to_regclass(v_table),'SELECT')
       or has_table_privilege('authenticated',to_regclass(v_table),'SELECT')
       or has_table_privilege('anon',to_regclass(v_table),'INSERT')
       or has_table_privilege('authenticated',to_regclass(v_table),'INSERT')
       or has_table_privilege('anon',to_regclass(v_table),'UPDATE')
       or has_table_privilege('authenticated',to_regclass(v_table),'UPDATE')
       or has_table_privilege('anon',to_regclass(v_table),'DELETE')
       or has_table_privilege('authenticated',to_regclass(v_table),'DELETE') then
      raise exception 'READINESS BLOCKED: client role has direct table access to %.',v_table;
    end if;
  end loop;

  foreach v_name in array array[
    'public.cr_list_podcast_workspace_roles(uuid)',
    'public.cr_set_podcast_workspace_role(uuid,uuid,text)',
    'public.cr_create_podcast_workspace_invitation(uuid,text,text)',
    'public.cr_list_podcast_workspace_invitations(uuid)',
    'public.cr_cancel_podcast_workspace_invitation(uuid,uuid)',
    'public.cr_accept_podcast_workspace_invitation(uuid)',
    'public.cr_revoke_podcast_workspace_member(uuid,uuid)',
    'public.cr_list_podcast_workspace_audit_events(uuid,timestamptz,text,text,integer)',
    'public.cr_get_podcast_workspace_access_review(uuid)'
  ] loop
    v_oid:=to_regprocedure(v_name);
    if v_oid is null then
      raise exception 'READINESS BLOCKED: required RPC % is missing.',v_name;
    end if;
    select p.prosecdef,p.proowner,p.proconfig,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec,
      exists(
        select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        where a.grantee=0 and a.privilege_type='EXECUTE'
      ) as public_exec
    into v_proc
    from pg_proc p where p.oid=v_oid;

    if not v_proc.prosecdef
       or pg_get_userbyid(v_proc.proowner)<>'postgres'
       or v_proc.proconfig is distinct from array['search_path=pg_catalog']
       or not v_proc.auth_exec
       or v_proc.anon_exec
       or v_proc.public_exec then
      raise exception 'READINESS BLOCKED: RPC security/ACL contract failed for %.',v_name;
    end if;
  end loop;

  v_oid:=to_regprocedure('private.cr_podcast_workspace_has_permission(uuid,uuid,text)');
  if v_oid is null
     or has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE') then
    raise exception 'READINESS BLOCKED: private permission helper is missing or client-executable.';
  end if;

  raise notice 'PASS: workspace role, invitation, audit, RLS, and RPC ACL preflight.';
end;
$phase230$;
