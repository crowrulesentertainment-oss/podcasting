\set ON_ERROR_STOP on
do $$
declare
  save_oid oid := 'public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint)'::regprocedure;
  get_oid oid := 'public.cr_get_episode_draft(uuid)'::regprocedure;
  delete_oid oid := 'public.cr_delete_episode_draft(uuid)'::regprocedure;
  public_exec boolean;
begin
  if not has_function_privilege('authenticated', save_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', get_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', delete_oid, 'EXECUTE') then
    raise exception 'Authenticated role must execute all three RPCs.';
  end if;
  if has_function_privilege('anon', save_oid, 'EXECUTE')
     or has_function_privilege('anon', get_oid, 'EXECUTE')
     or has_function_privilege('anon', delete_oid, 'EXECUTE') then
    raise exception 'Anonymous role must not execute draft RPCs.';
  end if;

  -- PUBLIC is an ACL grantee, not a normal database role. Inspect grantee 0
  -- directly instead of passing the string 'public' to has_function_privilege.
  select exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid in (save_oid, get_oid, delete_oid)
      and a.grantee = 0
      and a.privilege_type = 'EXECUTE'
  ) into public_exec;
  if public_exec then
    raise exception 'PUBLIC must not execute draft RPCs.';
  end if;

  if has_table_privilege('authenticated', 'private.cr_episode_drafts', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_drafts', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_drafts', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_drafts', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_drafts', 'SELECT') then
    raise exception 'Client roles must not have direct draft table grants.';
  end if;
  if not (select relrowsecurity from pg_class where oid='private.cr_episode_drafts'::regclass) then
    raise exception 'Draft table RLS must be enabled.';
  end if;
end
$$;
