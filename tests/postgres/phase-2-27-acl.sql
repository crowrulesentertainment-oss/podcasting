\set ON_ERROR_STOP on
do $phase227$
declare v_oid oid:='private.cr_podcast_workspace_has_permission(uuid,uuid,text)'::regprocedure;
begin
  if pg_get_userbyid((select proowner from pg_proc where oid=v_oid))<>'postgres'
     or not (select prosecdef from pg_proc where oid=v_oid)
     or (select proconfig from pg_proc where oid=v_oid)<>array['search_path=pg_catalog'] then
    raise exception 'Workspace permission helper security contract failed.';
  end if;
  if has_function_privilege('authenticated',v_oid,'EXECUTE')
     or has_function_privilege('anon',v_oid,'EXECUTE') then
    raise exception 'Workspace permission helper must not be directly callable by clients.';
  end if;
  if not has_function_privilege('authenticated','public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint)','EXECUTE')
     or not has_function_privilege('authenticated','public.cr_create_episode_production_task(uuid,uuid,text,text,text,text,timestamptz,uuid)','EXECUTE')
     or not has_function_privilege('authenticated','public.cr_decide_episode_draft_review(uuid,text,text)','EXECUTE') then
    raise exception 'Existing authenticated RPC access was not preserved.';
  end if;
  if has_function_privilege('anon','public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint)','EXECUTE')
     or has_function_privilege('anon','public.cr_create_episode_production_task(uuid,uuid,text,text,text,text,timestamptz,uuid)','EXECUTE') then
    raise exception 'Anonymous access to protected RPCs is not allowed.';
  end if;
end;
$phase227$;
select 'PASS: Phase 2.27 permission helper and RPC ACL checks.';
