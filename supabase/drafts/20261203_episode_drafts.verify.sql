-- DRAFT ONLY — post-application verification for Phase 2.4.
-- Run after the migration in a controlled test environment.
select to_regclass('private.cr_episode_drafts') as draft_table;
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in ('cr_save_episode_draft','cr_get_episode_draft','cr_delete_episode_draft')
order by p.proname;
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema='private' and table_name='cr_episode_drafts'
  and grantee in ('anon','authenticated','public');
-- Role matrix must also be exercised with real authenticated JWTs:
-- creator, can_manage=true collaborator, non-member, anonymous, admin-only user.
-- Confirm metadata saves do not mutate podcast_episodes or fire its triggers.
