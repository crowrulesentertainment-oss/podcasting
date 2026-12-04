\set ON_ERROR_STOP on
do $phase226$
declare
  list_oid oid:='public.cr_list_podcast_workspace_roles(uuid)'::regprocedure;
  set_oid oid:='public.cr_set_podcast_workspace_role(uuid,uuid,text)'::regprocedure;
  v_public boolean;
begin
  if not has_function_privilege('authenticated',list_oid,'EXECUTE')
     or not has_function_privilege('authenticated',set_oid,'EXECUTE') then
    raise exception 'Authenticated must execute workspace role RPCs.';
  end if;
  if has_function_privilege('anon',list_oid,'EXECUTE')
     or has_function_privilege('anon',set_oid,'EXECUTE') then
    raise exception 'Anonymous must not execute workspace role RPCs.';
  end if;
  select exists(select 1 from pg_proc p,lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid in (list_oid,set_oid) and a.grantee=0 and a.privilege_type='EXECUTE')
    into v_public;
  if v_public then raise exception 'PUBLIC must not execute workspace role RPCs.'; end if;
  if (select count(*) from pg_proc where oid in (list_oid,set_oid) and prosecdef
      and proconfig=array['search_path=pg_catalog'] and pg_get_userbyid(proowner)='postgres')<>2 then
    raise exception 'Workspace role RPC security contract failed.';
  end if;
  if not (select relrowsecurity from pg_class where oid='private.cr_podcast_workspace_roles'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_podcast_workspace_role_events'::regclass) then
    raise exception 'Workspace role tables must have RLS enabled.';
  end if;
  if has_table_privilege('authenticated','private.cr_podcast_workspace_roles','SELECT')
     or has_table_privilege('authenticated','private.cr_podcast_workspace_roles','INSERT')
     or has_table_privilege('authenticated','private.cr_podcast_workspace_role_events','SELECT')
     or has_table_privilege('anon','private.cr_podcast_workspace_roles','SELECT')
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_podcast_workspace_roles'::regclass))<>'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_podcast_workspace_role_events'::regclass))<>'postgres' then
    raise exception 'Workspace role tables must remain private and postgres-owned.';
  end if;
end;
$phase226$;
select 'PASS: Phase 2.26 role RPC ACL, ownership, RLS, and table isolation verified.';
