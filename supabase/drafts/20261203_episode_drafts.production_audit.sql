-- PHASE 2.13 — READ-ONLY production compatibility audit.
-- Safe to run against the live project: SELECT statements only.
-- Do not append DDL or apply the draft migration as part of this audit.

-- 1. Confirm the draft objects are still absent.
select
  to_regclass('private.cr_episode_drafts') as draft_table,
  to_regprocedure('public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint)') as save_rpc,
  to_regprocedure('public.cr_get_episode_draft(uuid)') as get_rpc,
  to_regprocedure('public.cr_delete_episode_draft(uuid)') as delete_rpc;

-- 2. Compare the production episode columns used by the editor and migration.
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema='public'
  and table_name='podcast_episodes'
  and column_name in ('id','podcast_id','title','description','show_notes',
    'transcript','tags','chapters','updated_at')
order by ordinal_position;

-- 3. Confirm foreign-key targets for the episode, podcast, creator, and user chain.
select conrelid::regclass as table_name, conname,
       pg_get_constraintdef(oid) as definition
from pg_constraint
where contype='f'
  and conrelid in (
    'public.podcast_episodes'::regclass,
    'public.podcasts'::regclass,
    'public.podcast_creators'::regclass,
    'public.creators'::regclass,
    'public.members'::regclass
  )
order by conrelid::regclass::text, conname;

-- 4. Inspect the exact production authorization helper definitions and owners.
select p.oid::regprocedure as signature,
       p.prosecdef as security_definer,
       pg_get_userbyid(p.proowner) as function_owner,
       p.proconfig as function_settings,
       p.proacl as function_acl,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='private'
  and p.proname in ('ensure_podcast_creator','can_manage_podcast')
order by p.proname;

-- 5. Confirm role access required by the existing helper chain.
select
  has_schema_privilege('authenticated','public','USAGE') as authenticated_public_usage,
  has_schema_privilege('authenticated','private','USAGE') as authenticated_private_usage,
  has_function_privilege('authenticated','private.ensure_podcast_creator()','EXECUTE') as authenticated_ensure_creator_execute,
  has_function_privilege('authenticated','private.can_manage_podcast(uuid)','EXECUTE') as authenticated_can_manage_execute;

-- 6. Inspect episode UPDATE triggers. Draft saves must not update this table.
select t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) as definition
from pg_trigger t
where t.tgrelid='public.podcast_episodes'::regclass
  and not t.tgisinternal
order by t.tgname;

-- 7. Inspect table owners and RLS posture for the relevant production tables.
select c.oid::regclass as table_name,
       pg_get_userbyid(c.relowner) as table_owner,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as force_rls
from pg_class c
where c.oid in (
  'public.podcast_episodes'::regclass,
  'public.podcasts'::regclass,
  'public.podcast_creators'::regclass,
  'public.creators'::regclass,
  'public.members'::regclass,
  'auth.users'::regclass
)
order by c.oid::regclass::text;
