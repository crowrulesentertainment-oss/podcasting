-- PHASE 2.8 REGRESSION HARNESS — TEST DATABASE ONLY.
-- Never run against production. This script creates and deletes a draft for the
-- configured fixture episode, then rolls back. It does not create fixture users
-- or episodes. Fill the fixture UUIDs below before running.
--
-- Required fixtures:
--   episode_id: existing podcast_episodes.id
--   creator_id: user authorized by private.can_manage_podcast()
--   manager_id: a distinct authorized manager/collaborator (optional; set NULL to skip)
--   outsider_id: authenticated user not authorized for the episode's podcast
--
-- Run as a database owner in a disposable Supabase project after applying
-- 20261203_episode_drafts.sql. The script simulates JWT claims while switching
-- to anon/authenticated roles. All changes are rolled back.

begin;

create temporary table cr_draft_test_config (
  episode_id uuid not null,
  creator_id uuid not null,
  manager_id uuid,
  reviewer_id uuid not null,
  outsider_id uuid not null,
  episode_updated_at timestamptz not null
) on commit drop;

-- REPLACE these values with isolated test fixture UUIDs and the episode's
-- current updated_at value. Do not use production user or episode IDs.
insert into cr_draft_test_config values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000002',
  null,
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000003',
  '2000-01-01T00:00:00Z'::timestamptz
);

create or replace function pg_temp.cr_assert(ok boolean, message text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'REGRESSION FAILURE: %', message;
  end if;
end;
$$;

create or replace function pg_temp.cr_expect_sqlstate(statement text, expected_state text)
returns void language plpgsql as $$
declare actual_state text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    if actual_state = expected_state then return; end if;
    raise exception 'Expected SQLSTATE %, received % (%).', expected_state, actual_state, sqlerrm;
  end;
  raise exception 'Expected SQLSTATE %, but statement succeeded.', expected_state;
end;
$$;

do $$
declare c record; actual_updated_at timestamptz; result jsonb; draft jsonb; history jsonb; reviews jsonb; review_id uuid; task_id uuid; tasks jsonb; notifications jsonb; comment_result jsonb;
begin
  select * into strict c from cr_draft_test_config;
  select updated_at into strict actual_updated_at
    from public.podcast_episodes where id=c.episode_id;
  perform pg_temp.cr_assert(actual_updated_at=c.episode_updated_at,
    'configured episode_updated_at does not match the fixture');

  -- Creator can create a version-1 draft.
  perform set_config('request.jwt.claim.sub', c.creator_id::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',c.creator_id::text,'role','authenticated')::text, true);
  set local role authenticated;
  result := public.cr_save_episode_draft(
    c.episode_id,
    jsonb_build_object('title','Regression draft','description','test','show_notes','test',
      'transcript','','tags',jsonb_build_array('test'),'chapters','[]'::jsonb),
    c.episode_updated_at, 0
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=1,'first save must create version 1');
  draft := public.cr_get_episode_draft(c.episode_id);
  perform pg_temp.cr_assert(draft->'payload'->>'title'='Regression draft',
    'creator must read their own draft');
  reset role;

  -- Exact expected version advances once; stale retry must conflict.
  set local role authenticated;
  result := public.cr_save_episode_draft(
    c.episode_id,
    jsonb_build_object('title','Regression draft v2','description','test','show_notes','test',
      'transcript','','tags',jsonb_build_array(),'chapters','[]'::jsonb),
    c.episode_updated_at, 1
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=2,'version 1 save must advance to 2');
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,1)$q$,
      c.episode_id,
      jsonb_build_object('title','stale','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb)::text,
      c.episode_updated_at::text),
    '40001'
  );
  -- A stale underlying episode timestamp must also conflict.
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      jsonb_build_object('title','stale episode base','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb)::text,
      (c.episode_updated_at - interval '1 second')::text),
    '40001'
  );
  -- Unsupported fields and malformed payload types are rejected.
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      (jsonb_build_object('title','bad','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb,'status','published'))::text,
      c.episode_updated_at::text),
    '22023'
  );
  -- Shared browser/server field limits and normalized tag rules.
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      jsonb_build_object('title','long description','description',repeat('x',5001),
        'show_notes','test','transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb)::text,
      c.episode_updated_at::text),
    '22023'
  );
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      jsonb_build_object('title','blank tag','description','test','show_notes','test',
        'transcript','','tags',jsonb_build_array('   '),'chapters','[]'::jsonb)::text,
      c.episode_updated_at::text),
    '22023'
  );

  -- Chapter entries must match the editor's supported string/object shapes.
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      jsonb_build_object('title','bad chapter','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,
        'chapters',jsonb_build_array(jsonb_build_object('title','Intro','unexpected','value')))::text,
      c.episode_updated_at::text),
    '22023'
  );
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      jsonb_build_object('title','bad chapter type','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters',jsonb_build_array(42))::text,
      c.episode_updated_at::text),
    '22023'
  );
  result := public.cr_save_episode_draft(
    c.episode_id,
    jsonb_build_object('title','valid chapters','description','test','show_notes','test',
      'transcript','','tags','[]'::jsonb,
      'chapters',jsonb_build_array('Intro',jsonb_build_object('title','Interview','startTime','00:30'))),
    c.episode_updated_at, 2
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=3,
    'supported string and object chapter entries must be accepted');

  -- Editing the underlying episode marks its private draft stale on read.
  reset role;
  update public.podcast_episodes
     set updated_at = c.episode_updated_at + interval '1 second'
   where id = c.episode_id;
  set local role authenticated;
  draft := public.cr_get_episode_draft(c.episode_id);
  perform pg_temp.cr_assert((draft->>'is_stale')::boolean,
    'read RPC must identify a draft whose base episode revision changed');
  perform pg_temp.cr_assert(draft->>'base_episode_updated_at' <> draft->>'current_episode_updated_at',
    'stale draft must expose both revision timestamps');
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,3)$q$,
      c.episode_id,
      jsonb_build_object('title','stale base','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb)::text,
      c.episode_updated_at::text),
    '40001'
  );
  -- Explicit rebase advances the draft version and binds it to the current episode revision.
  draft := public.cr_rebase_episode_draft(c.episode_id, 3, c.episode_updated_at);
  perform pg_temp.cr_assert((draft->>'version')::bigint=4,
    'explicit rebase must advance the draft version');
  perform pg_temp.cr_assert(
    (public.cr_get_episode_draft(c.episode_id)->>'is_stale')::boolean = false,
    'rebased draft must reference the current episode revision');
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_rebase_episode_draft(%L::uuid,4,%L::timestamptz)$q$,
      c.episode_id, (c.episode_updated_at + interval '1 second')::text),
    '22023'
  );
  reset role;
  select updated_at into strict actual_updated_at
    from public.podcast_episodes where id=c.episode_id;
  set local role authenticated;
  result := public.cr_save_episode_draft(
    c.episode_id,
    jsonb_build_object('title','Rebased and edited','description','test','show_notes','test',
      'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb),
    actual_updated_at, 4
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=5,
    'a rebased draft must accept a subsequent save at the new version');

  history := public.cr_list_episode_draft_versions(c.episode_id);
  perform pg_temp.cr_assert(jsonb_array_length(history)=5,
    'history must include each save and rebase snapshot');
  perform pg_temp.cr_assert(history->0->>'event_type'='save',
    'latest history event must describe the latest save');
  result := public.cr_restore_episode_draft_version(
    c.episode_id, 2, 5, actual_updated_at
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=6
    and (result->>'restored_from_version')::bigint=2,
    'restoring an earlier snapshot must create a new current version');
  draft := public.cr_get_episode_draft(c.episode_id);
  perform pg_temp.cr_assert(draft->'payload'->>'title'='Regression draft v2',
    'restore must recover the selected historical payload');
  history := public.cr_list_episode_draft_versions(c.episode_id);
  perform pg_temp.cr_assert(jsonb_array_length(history)=6
    and history->0->>'event_type'='restore',
    'restore must append an auditable restore snapshot');
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_restore_episode_draft_version(%L::uuid,1,5,%L::timestamptz)$q$,
      c.episode_id,actual_updated_at::text),
    '40001'
  );

  -- Owners/managers can request a version-specific review from a team editor.
  reviews := public.cr_list_episode_draft_reviewers(c.episode_id);
  perform pg_temp.cr_assert(reviews @> jsonb_build_array(jsonb_build_object(
    'user_id',c.reviewer_id::text,'display_name','Team member','role','editor')),
    'reviewer directory must include non-manager team editors');
  result := public.cr_request_episode_draft_review(c.episode_id,c.reviewer_id,6);
  review_id := (result->>'review_id')::uuid;
  perform pg_temp.cr_assert(result->>'status'='pending',
    'review request must begin pending');
  result := public.cr_create_episode_production_task(
    c.episode_id,c.reviewer_id,'Review episode introduction',
    'Check the opening and suggest any clarity improvements.',
    'editorial','high',null,review_id
  );
  task_id := (result->>'task_id')::uuid;
  perform pg_temp.cr_assert(result->>'status'='open'
    and (result->>'version')::bigint=1,
    'manager must create an assigned production task');
  tasks := public.cr_list_episode_production_tasks(c.episode_id);
  perform pg_temp.cr_assert(tasks @> jsonb_build_array(jsonb_build_object(
    'task_id',task_id::text,'assigned_to',c.reviewer_id::text,
    'draft_version',6,'source_review_id',review_id::text,'status','open')),
    'episode task board must show the assigned review-linked task');
  reviews := public.cr_list_episode_draft_reviews(c.episode_id);
  perform pg_temp.cr_assert(reviews @> jsonb_build_array(jsonb_build_object(
    'review_id',review_id::text,'status','pending','draft_version',6)),
    'draft owner must see their review request');

  -- Assigned reviewer can access the inbox, comment, and decide without manage rights.
  perform set_config('request.jwt.claim.sub',c.reviewer_id::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',c.reviewer_id::text,'role','authenticated')::text,true);
  set local role authenticated;
  reviews := public.cr_list_my_episode_draft_reviews();
  perform pg_temp.cr_assert(jsonb_array_length(reviews)=1
    and reviews->0->>'episode_title' is not null
    and reviews->0->'draft_payload'->>'title'='Regression draft v2',
    'assigned editor must see the requested draft snapshot in their review inbox');
  tasks := public.cr_list_my_episode_production_tasks();
  perform pg_temp.cr_assert(jsonb_array_length(tasks)=1
    and tasks->0->>'task_id'=task_id::text
    and tasks->0->>'draft_version'='6',
    'assigned editor must see the production task in their personal task inbox');
  notifications := public.cr_list_my_episode_production_notifications();
  perform pg_temp.cr_assert(jsonb_array_length(notifications)=1
    and notifications->0->>'task_id'=task_id::text
    and notifications->0->>'event_type'='task_assigned'
    and notifications->0->>'read_at' is null,
    'assigned editor must receive a private task-assignment notification');
  perform pg_temp.cr_assert(public.cr_mark_episode_production_notification_read(
    (notifications->0->>'notification_id')::bigint),
    'recipient must be able to mark their own notification read');
  notifications := public.cr_list_my_episode_production_notifications();
  perform pg_temp.cr_assert(notifications->0->>'read_at' is not null,
    'notification read state must persist');
  comment_result := public.cr_add_episode_production_task_comment(task_id,'I will review the introduction today.');
  perform pg_temp.cr_assert(comment_result ? 'comment_id',
    'assigned team editor must be able to add a task discussion comment');
  tasks := public.cr_list_episode_production_task_comments(task_id);
  perform pg_temp.cr_assert(jsonb_array_length(tasks)=1
    and tasks->0->>'body'='I will review the introduction today.',
    'task discussion must return the authorized comment');
  result := public.cr_update_episode_production_task_status(task_id,1,'in_progress');
  perform pg_temp.cr_assert(result->>'status'='in_progress'
    and (result->>'version')::bigint=2,
    'assigned editor must update task status with optimistic versioning');
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_update_episode_production_task_status(%L::uuid,1,%L)',
      task_id,'completed'),
    '40001'
  );
  result := public.cr_add_episode_draft_review_comment(review_id,'Please clarify the opening.');
  perform pg_temp.cr_assert(result ? 'comment_id',
    'assigned editor must be able to add a review comment');
  result := public.cr_decide_episode_draft_review(review_id,'approved','Editorial review complete.');
  perform pg_temp.cr_assert(result->>'status'='approved',
    'assigned non-manager editor must be able to approve the exact draft version');
  reset role;

  -- A subsequent request is automatically superseded when the draft advances.
  perform set_config('request.jwt.claim.sub',c.creator_id::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',c.creator_id::text,'role','authenticated')::text,true);
  set local role authenticated;
  result := public.cr_request_episode_draft_review(c.episode_id,c.reviewer_id,6);
  review_id := (result->>'review_id')::uuid;
  result := public.cr_save_episode_draft(
    c.episode_id,
    jsonb_build_object('title','Updated after review','description','test','show_notes','test',
      'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb),
    actual_updated_at,6
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=7,
    'editing after a review request must create the next draft version');
  reviews := public.cr_list_episode_draft_reviews(c.episode_id);
  perform pg_temp.cr_assert(reviews @> jsonb_build_array(jsonb_build_object(
    'review_id',review_id::text,'status','superseded','draft_version',6)),
    'a pending review must be superseded when its reviewed draft changes');

  reset role;
  update public.podcast_episodes set updated_at = c.episode_updated_at where id = c.episode_id;

  -- A deleted episode must cascade-delete its private draft row.
  insert into public.podcast_episodes(id, podcast_id, updated_at) values (
    '00000000-0000-0000-0000-000000000020',
    '00000000-0000-0000-0000-000000000010',
    c.episode_updated_at
  );
  set local role authenticated;
  result := public.cr_save_episode_draft(
    '00000000-0000-0000-0000-000000000020'::uuid,
    jsonb_build_object('title','Cascade fixture','description','test','show_notes','test',
      'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb),
    c.episode_updated_at, 0
  );
  perform pg_temp.cr_assert((result->>'version')::bigint=1,
    'cascade fixture draft must be created');
  reset role;
  delete from public.podcast_episodes where id='00000000-0000-0000-0000-000000000020';
  perform pg_temp.cr_assert(
    not exists (select 1 from private.cr_episode_drafts
      where episode_id='00000000-0000-0000-0000-000000000020'),
    'deleting an episode must cascade-delete its private drafts');
  perform pg_temp.cr_assert(
    not exists (select 1 from private.cr_episode_draft_versions
      where episode_id='00000000-0000-0000-0000-000000000020'),
    'deleting an episode must cascade-delete its private draft history');

  reset role;

  -- Authenticated outsider cannot read or write.
  perform set_config('request.jwt.claim.sub', c.outsider_id::text, true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',c.outsider_id::text,'role','authenticated')::text, true);
  set local role authenticated;
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_get_episode_draft(%L::uuid)',c.episode_id),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,0)$q$,
      c.episode_id,
      jsonb_build_object('title','unauthorized','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb)::text,
      c.episode_updated_at::text),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_rebase_episode_draft(%L::uuid,3,%L::timestamptz)$q$,
      c.episode_id, c.episode_updated_at::text),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_list_episode_draft_versions(%L::uuid)',c.episode_id),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_list_episode_draft_reviews(%L::uuid)',c.episode_id),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_list_episode_production_tasks(%L::uuid)',c.episode_id),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_list_episode_production_task_comments(%L::uuid)',task_id),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_add_episode_production_task_comment(%L::uuid,%L)',task_id,'No access'),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_update_episode_production_task_status(%L::uuid,2,%L)',
      task_id,'completed'),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_create_episode_production_task(%L::uuid,%L::uuid,%L)',
      c.episode_id,c.outsider_id,'Unauthorized task'),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_request_episode_draft_review(%L::uuid,%L::uuid,7)',
      c.episode_id,c.reviewer_id),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_add_episode_draft_review_comment(%L::uuid,%L)',
      review_id,'Unauthorized comment'),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_decide_episode_draft_review(%L::uuid,%L,%L)',
      review_id,'approved','Unauthorized decision'),
    '42501'
  );
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_restore_episode_draft_version(%L::uuid,1,6,%L::timestamptz)$q$,
      c.episode_id,c.episode_updated_at::text),
    '42501'
  );
  reset role;

  -- Anonymous role cannot invoke any authenticated-only RPC.
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  set local role anon;
  perform pg_temp.cr_expect_sqlstate(
    format('select public.cr_get_episode_draft(%L::uuid)',c.episode_id),
    '42501'
  );
  reset role;

  -- Optional manager test verifies manager access and per-user draft isolation.
  if c.manager_id is not null then
    perform set_config('request.jwt.claim.sub',c.manager_id::text,true);
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub',c.manager_id::text,'role','authenticated')::text,true);
    set local role authenticated;
    perform pg_temp.cr_assert(public.cr_get_episode_draft(c.episode_id) is null,
      'manager must not see creator private draft');
    result := public.cr_save_episode_draft(
      c.episode_id,
      jsonb_build_object('title','Manager private draft','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb),
      c.episode_updated_at,0
    );
    perform pg_temp.cr_assert((result->>'version')::bigint=1,
      'manager should create a separate per-user draft');
    perform pg_temp.cr_assert(public.cr_get_episode_draft(c.episode_id)->'payload'->>'title'
      ='Manager private draft','manager must read only their own draft');
    history := public.cr_list_episode_draft_versions(c.episode_id);
    perform pg_temp.cr_assert(jsonb_array_length(history)=1
      and history->0->'payload'->>'title'='Manager private draft',
      'manager must see only their own private version history');
    result := public.cr_reassign_episode_production_task(task_id,2,c.creator_id);
    perform pg_temp.cr_assert(result->>'assigned_to'=c.creator_id::text
      and (result->>'version')::bigint=3,
      'manager must be able to reassign an open production task with optimistic versioning');
    reset role;
  end if;

  -- Delete creator draft and confirm absence. Manager draft (if created) is
  -- separate and will be removed by transaction rollback.
  perform set_config('request.jwt.claim.sub',c.creator_id::text,true);
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',c.creator_id::text,'role','authenticated')::text,true);
  set local role authenticated;
  perform pg_temp.cr_assert(public.cr_delete_episode_draft(c.episode_id),
    'delete must return true for existing creator draft');
  perform pg_temp.cr_assert(public.cr_get_episode_draft(c.episode_id) is null,
    'deleted creator draft must not be returned');
  -- A stale nonzero version must not recreate a deleted draft.
  perform pg_temp.cr_expect_sqlstate(
    format($q$select public.cr_save_episode_draft(%L::uuid,%L::jsonb,%L::timestamptz,2)$q$,
      c.episode_id,
      jsonb_build_object('title','must not recreate','description','test','show_notes','test',
        'transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb)::text,
      c.episode_updated_at::text),
    '40001'
  );
  perform pg_temp.cr_assert(public.cr_get_episode_draft(c.episode_id) is null,
    'stale version must not recreate deleted draft');
  reset role;

  select updated_at into strict actual_updated_at
    from public.podcast_episodes where id=c.episode_id;
  perform pg_temp.cr_assert(actual_updated_at=c.episode_updated_at,
    'draft save must not update the underlying episode row');
end;
$$;

rollback;
