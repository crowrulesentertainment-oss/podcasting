\set ON_ERROR_STOP on
do $phase228$
declare v_name text; v_oid oid; v_proc record; v_table text;
begin
  for v_proc in
    select p.oid,p.proname,p.prosecdef,p.proowner,p.proconfig,
      has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,
      has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in (
      'cr_create_podcast_workspace_invitation','cr_list_podcast_workspace_invitations',
      'cr_cancel_podcast_workspace_invitation','cr_accept_podcast_workspace_invitation',
      'cr_revoke_podcast_workspace_member'
    )
  loop
    if not v_proc.prosecdef or pg_get_userbyid(v_proc.proowner)<>'postgres'
       or v_proc.proconfig<>array['search_path=pg_catalog']
       or not v_proc.auth_exec or v_proc.anon_exec then
      raise exception 'Phase 2.28 RPC security/ACL contract failed for %.',v_proc.proname;
    end if;
    if pg_get_functiondef(v_proc.oid) not ilike '%auth.uid()%' then
      raise exception 'Phase 2.28 RPC % is missing an auth.uid() check.',v_proc.proname;
    end if;
  end loop;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in (
      'cr_create_podcast_workspace_invitation','cr_list_podcast_workspace_invitations',
      'cr_cancel_podcast_workspace_invitation','cr_accept_podcast_workspace_invitation',
      'cr_revoke_podcast_workspace_member'))<>5 then
    raise exception 'One or more Phase 2.28 RPCs are missing.';
  end if;
  foreach v_table in array array[
    'private.cr_podcast_workspace_invitations',
    'private.cr_podcast_workspace_membership_events'
  ] loop
    if not (select relrowsecurity from pg_class where oid=v_table::regclass)
       or has_table_privilege('authenticated',v_table,'SELECT')
       or has_table_privilege('authenticated',v_table,'INSERT')
       or has_table_privilege('anon',v_table,'SELECT') then
      raise exception 'Private invitation table access contract failed for %.',v_table;
    end if;
  end loop;
end;
$phase228$;
select 'PASS: Phase 2.28 RPC ownership, auth checks, grants, and private-table isolation.';
