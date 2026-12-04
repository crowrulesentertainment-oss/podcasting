-- Phase 2.25 PostgreSQL regression: team activity, verified mentions, preferences.
\set ON_ERROR_STOP on
begin;

create temporary table phase225_temp_bootstrap(id integer) on commit drop;

create or replace function pg_temp.cr_assert(ok boolean, message text)
returns void language plpgsql as $phase225$
begin
  if ok is distinct from true then raise exception 'REGRESSION FAILURE: %',message; end if;
end;
$phase225$;

create or replace function pg_temp.cr_expect_sqlstate(statement text, expected_state text)
returns void language plpgsql as $phase225$
declare actual_state text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_state=returned_sqlstate;
    if actual_state=expected_state then return; end if;
    raise exception 'Expected SQLSTATE %, received % (%).',expected_state,actual_state,sqlerrm;
  end;
  raise exception 'Expected SQLSTATE %, but statement succeeded.',expected_state;
end;
$phase225$;

do $phase225$
declare
  v_episode uuid:='00000000-0000-0000-0000-000000000001';
  v_podcast uuid:='00000000-0000-0000-0000-000000000010';
  v_creator uuid:='00000000-0000-0000-0000-000000000002';
  v_editor uuid:='00000000-0000-0000-0000-000000000005';
  v_outsider uuid:='00000000-0000-0000-0000-000000000003';
  v_task uuid;
  v_comment bigint;
  v_prefs jsonb;
  v_feed jsonb;
  v_next jsonb;
  v_members jsonb;
  v_count integer;
begin
  perform set_config('request.jwt.claim.sub',v_creator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_creator::text,'role','authenticated')::text,true);
  set local role authenticated;

  v_prefs:=public.cr_get_my_episode_production_notification_preferences();
  perform pg_temp.cr_assert(v_prefs->>'task_assigned'='true'
    and v_prefs->>'task_reassigned'='true'
    and v_prefs->>'status_changed'='true'
    and v_prefs->>'comment_mentioned'='true',
    'missing preference row must default every notification category to enabled');

  v_members:=public.cr_list_episode_production_task_members(
    (public.cr_create_episode_production_task(v_episode,v_editor,'Phase 2.25 mention test',
      'test task','editorial','normal',null,null)->>'task_id')::uuid
  );
  v_task:=(public.cr_create_episode_production_task(v_episode,v_editor,'Second task for activity',
      'test task','editorial','normal',null,null)->>'task_id')::uuid;
  perform pg_temp.cr_assert(v_members @> jsonb_build_array(jsonb_build_object(
    'user_id',v_editor::text,'display_name','Team member')),
    'team member picker must return current members with display labels');
  perform pg_temp.cr_assert(not (v_members @> jsonb_build_array(jsonb_build_object(
    'user_id',v_outsider::text,'display_name','Team member'))),
    'team member picker must not include non-members');

  -- A current member may mention another current member; self-mentions are ignored.
  perform set_config('request.jwt.claim.sub',v_creator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_creator::text,'role','authenticated')::text,true);
  select (public.cr_add_episode_production_task_comment_with_mentions(
    v_task,'Please review the edit.',array[v_editor,v_creator,v_editor]
  )->>'comment_id')::bigint into v_comment;
  reset role;
  perform pg_temp.cr_assert(
    (select count(*)=1 from private.cr_episode_production_task_comment_mentions
      where comment_id=v_comment and mentioned_user_id=v_editor),
    'mention rows must deduplicate targets and ignore self-mentions');
  perform pg_temp.cr_assert(
    (select count(*)=1 from private.cr_episode_production_notifications
      where task_id=v_task and recipient_user_id=v_editor and event_type='comment_mentioned'),
    'verified mention must create one in-app notification');

  perform set_config('request.jwt.claim.sub',v_creator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_creator::text,'role','authenticated')::text,true);
  set local role authenticated;
  v_feed:=public.cr_list_episode_production_activity(v_podcast,null,null,1);
  perform pg_temp.cr_assert(jsonb_array_length(v_feed)=1,
    'activity feed must enforce requested bounded page size');
  perform pg_temp.cr_assert(not (v_feed->0 ? 'details'),
    'activity feed must never expose raw event details');
  v_next:=public.cr_list_episode_production_activity(
    v_podcast,(v_feed->0->>'created_at')::timestamptz,v_feed->0->>'activity_id',1
  );
  perform pg_temp.cr_assert(jsonb_array_length(v_next)=1
    and v_next->0->>'activity_id'<>v_feed->0->>'activity_id',
    'activity cursor must return a distinct older row');

  -- The editor can turn off mention notifications for their own account.
  reset role;
  perform set_config('request.jwt.claim.sub',v_editor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_editor::text,'role','authenticated')::text,true);
  set local role authenticated;
  v_prefs:=public.cr_update_my_episode_production_notification_preferences(true,true,true,false);
  perform pg_temp.cr_assert(v_prefs->>'comment_mentioned'='false',
    'preference update must persist the caller own setting');

  reset role;
  perform set_config('request.jwt.claim.sub',v_creator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_creator::text,'role','authenticated')::text,true);
  set local role authenticated;
  perform public.cr_add_episode_production_task_comment_with_mentions(
    v_task,'Second mention should be suppressed.',array[v_editor]
  );
  reset role;
  select count(*) into v_count from private.cr_episode_production_notifications
  where task_id=v_task and recipient_user_id=v_editor and event_type='comment_mentioned';
  perform pg_temp.cr_assert(v_count=1,
    'disabled mention preference must suppress future mention notifications');

  -- A team member cannot mention a user who is outside the podcast team.
  perform set_config('request.jwt.claim.sub',v_creator::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_creator::text,'role','authenticated')::text,true);
  set local role authenticated;
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_add_episode_production_task_comment_with_mentions(%L::uuid,%L,%L::uuid[])',
      v_task,'invalid target',array[v_outsider]::text),
    '42501');
  reset role;

  -- An authenticated non-member cannot inspect the feed or post comments.
  perform set_config('request.jwt.claim.sub',v_outsider::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_outsider::text,'role','authenticated')::text,true);
  set local role authenticated;
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_list_episode_production_activity(%L::uuid,null,null,25)',v_podcast),
    '42501');
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_add_episode_production_task_comment_with_mentions(%L::uuid,%L,%L::uuid[])',
      v_task,'invalid mention',array[v_editor]::text),
    '42501');
  reset role;
end
$phase225$;

rollback;
