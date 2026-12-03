-- DRAFT ONLY — post-application verification for Phase 2.4/2.7.
-- Run only in an isolated test project after applying the draft migration.
-- Read-only; no data or schema changes.

select
  to_regclass('private.cr_episode_drafts') as draft_table,
  coalesce((select c.relrowsecurity from pg_class c
            where c.oid=to_regclass('private.cr_episode_drafts')),false) as row_level_security_enabled;

with expected(name, signature) as (
  values
    ('cr_save_episode_draft', 'cr_save_episode_draft(uuid,jsonb,timestamp with time zone,bigint)'),
    ('cr_get_episode_draft', 'cr_get_episode_draft(uuid)'),
    ('cr_delete_episode_draft', 'cr_delete_episode_draft(uuid)')
),
actual as (
  select p.oid, p.proname,
         p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as signature,
         p.prosecdef as security_definer,
         p.proowner, p.proacl,
         pg_get_userbyid(p.proowner) as function_owner
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
)
select e.name, e.signature,
       a.oid is not null as function_exists,
       coalesce(a.security_definer,false) as security_definer,
       a.function_owner,
       coalesce(has_function_privilege('authenticated',a.oid,'EXECUTE'),false) as authenticated_can_execute,
       coalesce(has_function_privilege('anon',a.oid,'EXECUTE'),false) as anon_can_execute,
       coalesce((select bool_or(x.grantee=0 and x.privilege_type='EXECUTE')
                 from aclexplode(coalesce(a.proacl,acldefault('f',a.proowner))) x),false) as public_can_execute
from expected e
left join actual a on a.signature=e.signature
order by e.name;

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema='private' and table_name='cr_episode_drafts'
  and grantee in ('anon','authenticated','public')
order by grantee, privilege_type;

-- Review function_owner and confirm it owns the private table or has only
-- the minimum schema/table privileges required. Verify no client table grants.
-- Test with actual JWTs: creator, manager collaborator, non-member,
-- anonymous, and admin-only user. An admin-only user is denied unless the
-- existing private.can_manage_podcast helper explicitly authorizes them.
-- Test version 0 insert, version N update, stale version rejection, stale
-- episode timestamp rejection, two-user isolation, and delete isolation.
-- Confirm draft operations do not alter podcast_episodes or its trigger effects.
