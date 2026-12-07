# Phase 3.73 — Read-Only Staging Inspection Query Pack

**Status:** Prepared; not executed against any Supabase project  
**Branch:** main  
**Purpose:** Gather evidence before designing a staging-only listener collection sync migration  
**Safety:** All SQL below is SELECT-only. Do not paste DDL, DML, GRANT, REVOKE, ALTER, CREATE, DROP, or migration statements into a live project as part of this inspection.

## 0. Preconditions

1. Confirm the project is a dedicated staging project, not production. Record its project ref from the Dashboard and verify it independently.
2. Use a read-only database role if available. Do not put passwords, access tokens, API keys, or connection strings in evidence.
3. Record UTC inspection time, project ref, Postgres version, operator, and query execution method.
4. Save results. Record query errors rather than treating them as empty results.
5. Do not run against production as a substitute for missing staging.

## 1. Project and engine facts

```sql
-- 1A. PostgreSQL version and inspection timestamp
select current_timestamp as inspected_at,
       current_database() as database_name,
       current_user as inspection_role,
       version() as postgres_version;

-- 1B. Relevant installed extensions
select e.extname, e.extversion, n.nspname as extension_schema
from pg_extension e
join pg_namespace n on n.oid = e.extnamespace
where e.extname in ('pgcrypto', 'uuid-ossp', 'pg_graphql', 'pg_net', 'pg_cron')
order by e.extname;
```

## 2. Podcast/show catalog discovery

Do not assume the catalog table or primary key. Enumerate candidate relations and columns, then inspect constraints.

```sql
-- 2A. Candidate application tables/views
select n.nspname as schema_name, c.relname as relation_name,
       c.relkind as relation_kind, c.reltuples::bigint as estimated_rows
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r','p','v','m','f')
  and n.nspname not in ('pg_catalog','information_schema')
  and n.nspname not like 'pg_toast%'
  and (c.relname ilike '%podcast%' or c.relname ilike '%show%'
       or c.relname ilike '%episode%')
order by n.nspname, c.relname;

-- 2B. Candidate columns and exact SQL types
select table_schema, table_name, ordinal_position, column_name,
       data_type, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema not in ('pg_catalog','information_schema')
  and (table_name ilike '%podcast%' or table_name ilike '%show%'
       or table_name ilike '%episode%')
order by table_schema, table_name, ordinal_position;

-- 2C. Primary, unique, and foreign-key constraints
select ns.nspname as schema_name, rel.relname as table_name,
       con.conname as constraint_name, con.contype as constraint_type,
       pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class rel on rel.oid = con.conrelid
join pg_namespace ns on ns.oid = rel.relnamespace
where ns.nspname not in ('pg_catalog','information_schema')
  and (rel.relname ilike '%podcast%' or rel.relname ilike '%show%'
       or rel.relname ilike '%episode%')
order by ns.nspname, rel.relname, con.contype, con.conname;

-- 2D. Foreign keys that reference candidate show/podcast relations
select src_ns.nspname as source_schema, src.relname as source_table,
       con.conname as foreign_key_name, dst_ns.nspname as target_schema,
       dst.relname as target_table,
       pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con
join pg_class src on src.oid = con.conrelid
join pg_namespace src_ns on src_ns.oid = src.relnamespace
join pg_class dst on dst.oid = con.confrelid
join pg_namespace dst_ns on dst_ns.oid = dst.relnamespace
where con.contype = 'f'
  and (dst.relname ilike '%podcast%' or dst.relname ilike '%show%')
order by source_schema, source_table, foreign_key_name;
```

**Decision gate:** Prove the show catalog primary key, exact type, and canonical relationship from constraints and application usage. Estimated row counts are not proof. If the authoritative show relation remains ambiguous, stop and request a code-level catalog mapping review.

## 3. Existing collections, playlists, and bookmarks

```sql
-- 3A. Candidate relation inventory
select n.nspname as schema_name, c.relname as relation_name,
       c.relkind as relation_kind
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r','p','v','m')
  and n.nspname not in ('pg_catalog','information_schema')
  and (c.relname ilike '%collection%' or c.relname ilike '%playlist%'
       or c.relname ilike '%bookmark%')
order by n.nspname, c.relname;

-- 3B. Candidate columns
select table_schema, table_name, ordinal_position, column_name,
       data_type, udt_name, is_nullable
from information_schema.columns
where table_schema not in ('pg_catalog','information_schema')
  and (table_name ilike '%collection%' or table_name ilike '%playlist%'
       or table_name ilike '%bookmark%')
order by table_schema, table_name, ordinal_position;

-- 3C. Index definitions
select ns.nspname as schema_name, tbl.relname as table_name,
       idx.relname as index_name, pg_get_indexdef(idx.oid) as index_definition
from pg_index i
join pg_class tbl on tbl.oid = i.indrelid
join pg_namespace ns on ns.oid = tbl.relnamespace
join pg_class idx on idx.oid = i.indexrelid
where ns.nspname not in ('pg_catalog','information_schema')
  and (tbl.relname ilike '%collection%' or tbl.relname ilike '%playlist%'
       or tbl.relname ilike '%bookmark%')
order by ns.nspname, tbl.relname, idx.relname;
```

Do not repurpose episode playlists or community bookmark collections for show-based personal collections without a separate product/data-model decision.

## 4. RLS state and policies

```sql
-- 4A. RLS flags and table owners
select n.nspname as schema_name, c.relname as table_name,
       pg_get_userbyid(c.relowner) as owner_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r','p')
  and n.nspname not in ('pg_catalog','information_schema')
  and (c.relname ilike '%collection%' or c.relname ilike '%playlist%'
       or c.relname ilike '%bookmark%')
order by n.nspname, c.relname;

-- 4B. Policy definitions and commands
select schemaname, tablename, policyname, permissive,
       roles, cmd, qual, with_check
from pg_policies
where schemaname not in ('pg_catalog','information_schema')
  and (tablename ilike '%collection%' or tablename ilike '%playlist%'
       or tablename ilike '%bookmark%')
order by schemaname, tablename, policyname;
```

Review SELECT, INSERT, UPDATE, and DELETE independently. UPDATE policies require review of both USING and WITH CHECK. Confirm ownership is derived from verified identity (normally auth.uid()), not user-editable metadata or caller-provided owner fields.

## 5. Grants and default privileges

```sql
-- 5A. Table/view grants for candidate relations
select table_schema, table_name, grantee, privilege_type, is_grantable
from information_schema.role_table_grants
where table_schema not in ('pg_catalog','information_schema')
  and (table_name ilike '%collection%' or table_name ilike '%playlist%'
       or table_name ilike '%bookmark%')
order by table_schema, table_name, grantee, privilege_type;

-- 5B. Schema privileges for Data API roles
select n.nspname as schema_name, r.rolname as role_name,
       has_schema_privilege(r.oid, n.oid, 'USAGE') as can_use_schema,
       has_schema_privilege(r.oid, n.oid, 'CREATE') as can_create_in_schema
from pg_namespace n
cross join pg_roles r
where r.rolname in ('anon','authenticated','service_role')
  and n.nspname not in ('pg_catalog','information_schema')
order by n.nspname, r.rolname;

-- 5C. Routine execution privileges for candidate sync functions
select n.nspname as schema_name, p.proname as routine_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,
       p.provolatile as volatility,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
       pg_get_userbyid(p.proowner) as owner_name
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname ilike '%collection%' or p.proname ilike '%sync%'
order by n.nspname, p.proname, arguments;

-- 5D. Default privileges for future objects
select defaclrole::regrole as creator_role,
       n.nspname as schema_name, defaclobjtype as object_type,
       defaclacl as default_acl
from pg_default_acl d
left join pg_namespace n on n.oid = d.defaclnamespace
order by creator_role::text, schema_name, object_type;
```

Catalog ACLs are evidence, not a complete authorization proof. Review ownership, inherited role membership, PUBLIC privileges, default ACLs, and actual API configuration. Check PUBLIC EXECUTE on exposed functions explicitly.

## 6. Function definitions and dependencies

```sql
-- 6A. Definitions of candidate routines; redact sensitive literals before sharing
select n.nspname as schema_name, p.proname as routine_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname ilike '%collection%' or p.proname ilike '%sync%'
order by n.nspname, p.proname, arguments;

-- 6B. Views/materialized views depending on candidate collection objects
select dependent_ns.nspname as dependent_schema,
       dependent.relname as dependent_relation,
       referenced_ns.nspname as referenced_schema,
       referenced.relname as referenced_relation, dep.deptype
from pg_depend dep
join pg_rewrite rw on rw.oid = dep.objid
join pg_class dependent on dependent.oid = rw.ev_class
join pg_namespace dependent_ns on dependent_ns.oid = dependent.relnamespace
join pg_class referenced on referenced.oid = dep.refobjid
join pg_namespace referenced_ns on referenced_ns.oid = referenced.relnamespace
where referenced.relname ilike '%collection%'
   or referenced.relname ilike '%playlist%'
   or referenced.relname ilike '%bookmark%'
order by referenced_ns.nspname, referenced.relname,
         dependent_ns.nspname, dependent.relname;
```

Function definitions can contain implementation details. Redact credentials or private literals before exporting evidence. Never export JWTs, passwords, API keys, or connection strings.

## 7. Dashboard-only configuration evidence

These settings cannot be conclusively inferred from SQL inventory alone. Capture the displayed values with project ref visible and secrets hidden:

- **Integrations → Data API → Settings:** Data API enabled/disabled; exact Exposed schemas and their order; exposed tables/functions controls; automatic exposure behavior.
- **Database settings/configuration:** any manual PostgREST overrides, including pgrst.db_schemas or pre-request function configuration, if displayed.
- **Edge Functions:** deployed function names and runtime versions only; do not expose secrets or edit settings.
- **Project identity:** project ref and project name, cross-checked against the intended staging environment.

Data API schema exposure, PostgreSQL grants, and RLS are separate controls: exposure determines which schemas PostgREST serves, grants determine object reachability, and RLS determines row access.

## 8. Evidence worksheet

| Field | Value |
|---|---|
| Project ref / environment | |
| Inspection timestamp (UTC) | |
| PostgreSQL version | |
| Read-only role used | |
| Query ID | |
| Result / row count | |
| Error, if any | |
| Evidence file reference | |
| Reviewer / notes | |

Required evidence:
- [ ] Project confirmed as dedicated staging.
- [ ] Show catalog primary key and exact type proven.
- [ ] Existing playlist/bookmark data model mapped.
- [ ] Candidate table owners, RLS flags, and policies recorded.
- [ ] Table, schema, routine, PUBLIC, and default privileges reviewed.
- [ ] Function definitions and dependencies reviewed.
- [ ] Data API exposed schemas and automatic exposure settings captured from Dashboard.
- [ ] Manual PostgREST overrides documented.
- [ ] No query or step changed database state.

## 9. Stop conditions

Stop and report a blocker if project identity cannot be proven as staging; a query requires unavailable elevated privileges; catalog identity remains ambiguous; sensitive function definitions cannot be safely redacted; Dashboard exposure settings conflict with grants or cannot be inspected; or evidence suggests broad grants, PUBLIC function execution, missing RLS, or cross-user access.

Do not fix findings during this inspection. Remediation requires a separately reviewed change plan and explicit approval.

## 10. References

- [Supabase Securing your API](https://supabase.com/docs/guides/api/securing-your-api)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase Using Custom Schemas](https://supabase.com/docs/guides/api/using-custom-schemas)
- [Breaking change: tables no longer automatically exposed](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)

**Phase conclusion:** This query pack is ready for an approved read-only staging review. It has not been executed against staging or production and does not authorize schema, grant, policy, or Data API changes.
