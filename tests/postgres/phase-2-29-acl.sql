\set ON_ERROR_STOP on
do $phase229$
declare v_proc record;
begin
  for v_proc in
    select p.oid,p.proname,p.prosecdef,p.proowner,p.proconfig,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in (
      'cr_list_podcast_workspace_audit_events','cr_get_podcast_workspace_access_review'
    )
  loop
    if not v_proc.prosecdef or pg_get_userbyid(v_proc.proowner)<>'postgres'
       or v_proc.proconfig<>array['search_path=pg_catalog']
       or not v_proc.auth_exec or v_proc.anon_exec
       or pg_get_functiondef(v_proc.oid) not ilike '%auth.uid()%' then
      raise exception 'Phase 2.29 RPC security/ACL contract failed for %.',v_proc.proname;
    end if;
  end loop;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in (
      'cr_list_podcast_workspace_audit_events','cr_get_podcast_workspace_access_review'))<>2 then
    raise exception 'Phase 2.29 RPCs are missing.';
  end if;
end;
$phase229$;
select 'PASS: Phase 2.29 audit RPC ownership, auth checks, and grants.';
