-- Phase 3.84 — read-only Supabase authorization inventory.
-- Execute ONLY against an explicitly approved dedicated staging project.
-- Do not run against production. This file performs catalog SELECTs only.
\set ON_ERROR_STOP on
begin transaction read only;

-- 1. Project/database identity. Confirm the project ref separately in Dashboard;
-- database name alone is not sufficient to prove the environment.
select current_database() as database_name,
       current_user as inspection_role,
       current_setting('server_version') as postgres_version,
       transaction_read_only as read_only_transaction
from pg_settings
where name = 'transaction_read_only';

-- 2. Relevant schemas and relation inventory, including RLS and FORCE RLS.
select n.nspname as schema_name, c.relname as relation_name,
       case c.relkind when 'r' then 'table' when 'p' then 'partitioned table'
         when 'v' then 'view' when 'm' then 'materialized view'
         when 'f' then 'foreign table' else c.relkind::text end as relation_type,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls,
       pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','private','storage','realtime')
  and c.relkind in ('r','p','v','m','f')
order by n.nspname,c.relname;

-- 3. Policies: command, target roles, USING and WITH CHECK.
select schemaname, tablename, policyname, permissive, roles, cmd,
       qual as using_expression, with_check
from pg_policies
where schemaname in ('public','private','storage','realtime')
order by schemaname,tablename,policyname;

-- 4. Table/view/sequence grants for API and server roles.
select table_schema,table_name,grantee,privilege_type,is_grantable
from information_schema.role_table_grants
where table_schema in ('public','private','storage','realtime')
  and grantee in ('anon','authenticated','service_role','PUBLIC')
order by table_schema,table_name,grantee,privilege_type;

select sequence_schema,sequence_name,grantee,privilege_type
from information_schema.role_usage_grants
where object_type='SEQUENCE'
  and sequence_schema in ('public','private','storage','realtime')
  and grantee in ('anon','authenticated','service_role','PUBLIC')
order by sequence_schema,sequence_name,grantee;

-- 5. View security mode and definitions. Review definitions for private columns
-- and SECURITY INVOKER behavior; don't export sensitive data.
select n.nspname as schema_name, c.relname as view_name,
       coalesce((select option_value
                 from pg_options_to_table(c.reloptions)
                 where option_name='security_invoker'),'false') as security_invoker,
       pg_get_viewdef(c.oid,true) as view_definition
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where c.relkind='v' and n.nspname in ('public','private')
order by n.nspname,c.relname;

-- 6. Function metadata, security mode, search_path, and EXECUTE grants.
select n.nspname as schema_name, p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as identity_arguments,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       coalesce(array_to_string(p.proacl, E'\n'),'default ACL') as acl,
       pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private','storage','realtime')
order by n.nspname,p.proname,identity_arguments;

-- 7. Role attributes relevant to bypassing RLS.
select rolname, rolsuper, rolbypassrls, rolcanlogin
from pg_roles
where rolname in ('anon','authenticated','service_role','postgres')
order by rolname;

-- 8. Storage buckets and object policies. Bucket visibility is configuration;
-- inspect policy rows separately from bucket metadata.
select id,name,public,file_size_limit,allowed_mime_types
from storage.buckets
order by id;

select schemaname,tablename,policyname,roles,cmd,qual,with_check
from pg_policies
where schemaname='storage'
order by tablename,policyname;

-- 9. Realtime publication membership. This does not prove websocket auth.
select p.pubname, n.nspname as schema_name, c.relname as table_name
from pg_publication p
left join pg_publication_rel pr on pr.prpubid=p.oid
left join pg_class c on c.oid=pr.prrelid
left join pg_namespace n on n.oid=c.relnamespace
where p.pubname='supabase_realtime'
order by n.nspname,c.relname;

-- 10. Data API exposure cannot be authoritatively inferred from these SQL
-- catalogs alone. Record the Dashboard Data API exposed-schema allowlist,
-- API grants, and project ref in the accompanying evidence worksheet.

rollback;
