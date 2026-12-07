-- Phase 3.3 — read-only staging preflight
-- Run ONLY against a dedicated staging project after applying the Phase 2.9 migration.
-- This script does not create fixtures or modify data.

do $$
declare
  v_missing text;
  v_trigger_count integer;
begin
  if to_regclass('public.podcast_editorial_notification_outbox') is null then
    raise exception 'FAIL: outbox table is not installed in this staging database';
  end if;

  select string_agg(required.column_name, ', ')
    into v_missing
  from (values
    ('id'),('review_id'),('episode_id'),('recipient_user_id'),('event_type'),
    ('title'),('message'),('dedupe_key'),('status'),('attempts'),
    ('next_attempt_at'),('locked_at'),('lock_token'),('last_error'),('created_at'),
    ('updated_at'),('delivered_at')
  ) as required(column_name)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema='public'
      and c.table_name='podcast_editorial_notification_outbox'
      and c.column_name=required.column_name
  );
  if v_missing is not null then
    raise exception 'FAIL: outbox columns missing: %', v_missing;
  end if;

  select count(*) into v_trigger_count
  from pg_trigger
  where tgrelid='public.podcast_episode_editorial_reviews'::regclass
    and not tgisinternal
    and tgname in (
      'podcast_editorial_notification_enqueue_insert',
      'podcast_editorial_notification_enqueue_update'
    );
  if v_trigger_count <> 2 then
    raise exception 'FAIL: expected 2 editorial outbox triggers, found %', v_trigger_count;
  end if;

  if not (select relrowsecurity from pg_class where oid='public.podcast_editorial_notification_outbox'::regclass) then
    raise exception 'FAIL: outbox RLS is not enabled';
  end if;

  if has_table_privilege('anon','public.podcast_editorial_notification_outbox','select')
     or has_table_privilege('authenticated','public.podcast_editorial_notification_outbox','select')
     or has_table_privilege('anon','public.podcast_editorial_notification_outbox','insert')
     or has_table_privilege('authenticated','public.podcast_editorial_notification_outbox','insert')
     or has_table_privilege('anon','public.podcast_editorial_notification_outbox','update')
     or has_table_privilege('authenticated','public.podcast_editorial_notification_outbox','update')
     or has_table_privilege('anon','public.podcast_editorial_notification_outbox','delete')
     or has_table_privilege('authenticated','public.podcast_editorial_notification_outbox','delete') then
    raise exception 'FAIL: API roles have direct outbox table access';
  end if;

  if not has_table_privilege('service_role','public.podcast_editorial_notification_outbox','select')
     or not has_table_privilege('service_role','public.podcast_editorial_notification_outbox','insert')
     or not has_table_privilege('service_role','public.podcast_editorial_notification_outbox','update') then
    raise exception 'FAIL: service_role is missing required outbox privileges';
  end if;

  if has_function_privilege('anon','public.podcast_editorial_notification_enqueue()','execute')
     or has_function_privilege('authenticated','public.podcast_editorial_notification_enqueue()','execute') then
    raise exception 'FAIL: API roles can directly execute the trigger function';
  end if;

  if to_regclass('public.podcast_creator_notifications_editorial_outbox_uidx') is null then
    raise exception 'FAIL: atomic editorial notification dedupe index is missing';
  end if;

  raise notice 'PASS: outbox schema, lease token, dedupe index, two triggers, RLS, and API-role privilege checks';
end;
$$;

-- Confirm the production notification type CHECK still accepts the worker's value.
do $$
declare
  v_constraint text;
begin
  select pg_get_constraintdef(oid) into v_constraint
  from pg_constraint
  where conrelid='public.podcast_creator_notifications'::regclass
    and conname='podcast_creator_notifications_notification_type_check';
  if v_constraint is null or position('publishing' in v_constraint)=0 then
    raise exception 'FAIL: notification type CHECK does not allow publishing';
  end if;
  raise notice 'PASS: publishing notification type is allowed';
end;
$$;
