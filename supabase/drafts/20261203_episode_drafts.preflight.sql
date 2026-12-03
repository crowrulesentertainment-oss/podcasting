-- Phase 2.6/2.7 preflight and postflight checks.
-- Read-only; run only in an isolated test database after migration application.

with expected_functions(signature) as (
  values
    ('cr_save_episode_draft(uuid,jsonb,timestamp with time zone,bigint)'),
    ('cr_get_episode_draft(uuid)'),
    ('cr_delete_episode_draft(uuid)')
),
actual_functions as (
  select p.oid, p.proname,
         p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as signature,
         p.prosecdef as security_definer,
         p.proowner, p.proacl,
         pg_get_userbyid(p.proowner) as function_owner
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.proname in ('cr_save_episode_draft','cr_get_episode_draft','cr_delete_episode_draft')
)
select e.signature,
       a.oid is not null as function_exists,
       coalesce(a.security_definer,false) as security_definer,
       coalesce(has_function_privilege('authenticated',a.oid,'EXECUTE'),false) as authenticated_can_execute,
       coalesce(has_function_privilege('anon',a.oid,'EXECUTE'),false) as anon_can_execute,
       coalesce((select bool_or(x.grantee=0 and x.privilege_type='EXECUTE')
                 from aclexplode(coalesce(a.proacl,acldefault('f',a.proowner))) x),false) as public_can_execute,
       a.function_owner
from expected_functions e
left join actual_functions a using(signature)
order by e.signature;

select
  to_regclass('private.cr_episode_drafts') is not null as draft_table_exists,
  coalesce((select c.relrowsecurity from pg_class c
            where c.oid=to_regclass('private.cr_episode_drafts')),false) as rls_enabled,
  coalesce(has_schema_privilege('anon','private','USAGE'),false) as anon_has_private_schema_usage,
  coalesce(has_schema_privilege('authenticated','private','USAGE'),false) as authenticated_has_private_schema_usage;

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema='private' and table_name='cr_episode_drafts'
  and grantee in ('anon','authenticated','public')
order by grantee, privilege_type;

-- Expected: three SECURITY DEFINER RPCs; authenticated EXECUTE=true;
-- anon and PUBLIC EXECUTE=false; private table exists with RLS enabled;
-- no direct table grants to client roles. Review function_owner and verify
-- its effective access to the private table and authorization helper.
