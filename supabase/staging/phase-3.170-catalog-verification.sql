-- Phase 3.170: READ-ONLY catalog evidence query.
-- RUN ONLY against a separately provisioned, isolated STAGING project.
-- Never run this script against production as a substitute for staging.
-- This statement is one SELECT; it reads PostgreSQL catalogs only and changes no schema/data/grants/policies.
with expected_tables(table_name) as (
  values ('cr_podcast_playlists_v5'), ('cr_podcast_playlist_items_v5'), ('podcast_episodes')
),
table_state as (
  select e.table_name,
         (c.oid is not null) as exists,
         case when c.oid is null then null else c.relrowsecurity end as rls_enabled,
         case when c.oid is null then null else c.relforcerowsecurity end as rls_forced,
         case when c.oid is null then null else c.relkind end as relation_kind
  from expected_tables e
  left join pg_class c on c.oid = to_regclass('public.' || e.table_name)
),
columns_state as (
  select table_name, jsonb_agg(jsonb_build_object(
    'column', column_name, 'type', data_type, 'udt', udt_name,
    'nullable', is_nullable, 'default', column_default
  ) order by ordinal_position) as columns
  from information_schema.columns
  where table_schema='public'
    and table_name in ('cr_podcast_playlists_v5','cr_podcast_playlist_items_v5','podcast_episodes')
  group by table_name
),
constraints_state as (
  select tc.table_name, jsonb_agg(jsonb_build_object(
    'name',tc.constraint_name,'type',tc.constraint_type,'definition',pg_get_constraintdef(pc.oid)
  ) order by tc.constraint_name) as constraints
  from information_schema.table_constraints tc
  join pg_constraint pc on pc.conname=tc.constraint_name
  join pg_namespace pn on pn.oid=pc.connamespace and pn.nspname=tc.constraint_schema
  where tc.constraint_schema='public'
    and tc.table_name in ('cr_podcast_playlists_v5','cr_podcast_playlist_items_v5','podcast_episodes')
  group by tc.table_name
),
policies_state as (
  select tablename, jsonb_agg(jsonb_build_object(
    'name',policyname,'command',cmd,'roles',roles,'using',qual,'with_check',with_check
  ) order by policyname) as policies
  from pg_policies
  where schemaname='public'
    and tablename in ('cr_podcast_playlists_v5','cr_podcast_playlist_items_v5','podcast_episodes')
  group by tablename
),
table_grants_state as (
  select table_name, jsonb_agg(jsonb_build_object(
    'grantee',grantee,'privilege',privilege_type,'grantable',is_grantable
  ) order by grantee,privilege_type) as grants
  from information_schema.role_table_grants
  where table_schema='public'
    and table_name in ('cr_podcast_playlists_v5','cr_podcast_playlist_items_v5','podcast_episodes')
    and grantee in ('anon','authenticated','service_role','PUBLIC')
  group by table_name
),
functions_state as (
  select n.nspname as schema_name,p.proname as function_name,
         pg_get_function_identity_arguments(p.oid) as arguments,
         pg_get_function_result(p.oid) as returns,
         p.prosecdef as security_definer,p.provolatile as volatility,
         p.proconfig as function_settings,
         has_function_privilege('anon',p.oid,'EXECUTE') as anon_can_execute,
         has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_can_execute,
         has_function_privilege('service_role',p.oid,'EXECUTE') as service_role_can_execute
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','api')
    and (p.proname ilike '%playlist%' or p.proname ilike '%episode%')
)
select jsonb_build_object(
  'report_type','crowrules-phase-3.170-catalog-evidence',
  'generated_at',now(),
  'database',current_database(),
  'session_role',current_user,
  'expected_tables',(select jsonb_agg(to_jsonb(t) order by table_name) from table_state t),
  'columns',(select coalesce(jsonb_agg(jsonb_build_object('table',table_name,'columns',columns) order by table_name),'[]'::jsonb) from columns_state),
  'constraints',(select coalesce(jsonb_agg(jsonb_build_object('table',table_name,'constraints',constraints) order by table_name),'[]'::jsonb) from constraints_state),
  'policies',(select coalesce(jsonb_agg(jsonb_build_object('table',tablename,'policies',policies) order by tablename),'[]'::jsonb) from policies_state),
  'table_grants',(select coalesce(jsonb_agg(jsonb_build_object('table',table_name,'grants',grants) order by table_name),'[]'::jsonb) from table_grants_state),
  'candidate_functions',(select coalesce(jsonb_agg(to_jsonb(f) order by schema_name,function_name,arguments),'[]'::jsonb) from functions_state)
) as phase_3_170_catalog_evidence;
