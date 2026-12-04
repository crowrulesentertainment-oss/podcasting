\set ON_ERROR_STOP on
begin;
-- Owner/legacy manager assigns a viewer role.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select public.cr_set_podcast_workspace_role('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000005','viewer');
-- Viewer may read workspace but cannot edit, review, comment, or manage tasks.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $phase227$
declare v_updated timestamptz; v_payload jsonb;
begin
  if not private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'read_workspace') then raise exception 'Viewer must read workspace.'; end if;
  if private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'edit_draft')
     or private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'request_review')
     or private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'manage_tasks')
     or private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'comment_task') then
    raise exception 'Viewer received a write permission.';
  end if;
  select updated_at into v_updated from public.podcast_episodes where id='00000000-0000-0000-0000-000000000001';
  v_payload:=jsonb_build_object('title','Viewer must not save','description','','show_notes','','transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb);
  begin
    perform public.cr_save_episode_draft('00000000-0000-0000-0000-000000000001',v_payload,v_updated,0);
    raise exception 'Viewer draft save unexpectedly succeeded.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cr_create_episode_production_task('00000000-0000-0000-0000-000000000001',auth.uid(),'Viewer task','','editorial','normal',null,null);
    raise exception 'Viewer task creation unexpectedly succeeded.';
  exception when insufficient_privilege then null; end;
end;
$phase227$;

-- Manager grants Editor: can save and request review, but cannot create/reassign tasks.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select public.cr_set_podcast_workspace_role('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000005','editor');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $phase227$
declare v_updated timestamptz; v_payload jsonb; v_result jsonb;
begin
  if not private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'edit_draft')
     or not private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'update_assigned_task')
     or private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'manage_tasks') then
    raise exception 'Editor permission matrix is incorrect.';
  end if;
  select updated_at into v_updated from public.podcast_episodes where id='00000000-0000-0000-0000-000000000001';
  v_payload:=jsonb_build_object('title','Editor draft','description','','show_notes','','transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb);
  v_result:=public.cr_save_episode_draft('00000000-0000-0000-0000-000000000001',v_payload,v_updated,0);
  if (v_result->>'version')::bigint<>1 then raise exception 'Editor could not save draft.'; end if;
  begin
    perform public.cr_create_episode_production_task('00000000-0000-0000-0000-000000000001',auth.uid(),'Editor task','','editorial','normal',null,null);
    raise exception 'Editor task creation unexpectedly succeeded.';
  exception when insufficient_privilege then null; end;
end;
$phase227$;

-- Producer may create/reassign tasks. Assigned editors can advance their own task.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select public.cr_set_podcast_workspace_role('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000005','producer');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $phase227$
declare v_task jsonb; v_id uuid; v_result jsonb;
begin
  v_task:=public.cr_create_episode_production_task('00000000-0000-0000-0000-000000000001',auth.uid(),'Producer task','','editorial','normal',null,null);
  v_id:=(v_task->>'task_id')::uuid;
  v_result:=public.cr_update_episode_production_task_status(v_id,1,'in_progress');
  if v_result->>'status'<>'in_progress' then raise exception 'Assigned producer could not update task status.'; end if;
  v_result:=public.cr_reassign_episode_production_task(v_id,2,'00000000-0000-0000-0000-000000000004');
  if v_result->>'assigned_to'<>'00000000-0000-0000-0000-000000000004' then raise exception 'Producer could not reassign task.'; end if;
end;
$phase227$;

-- Assigned Reviewer role can decide a review; Viewer cannot.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $phase227$
declare v_updated timestamptz; v_payload jsonb;
begin
  select updated_at into v_updated from public.podcast_episodes where id='00000000-0000-0000-0000-000000000001';
  v_payload:=jsonb_build_object('title','Manager review draft','description','','show_notes','','transcript','','tags','[]'::jsonb,'chapters','[]'::jsonb);
  perform public.cr_save_episode_draft('00000000-0000-0000-0000-000000000001',v_payload,v_updated,0);
end;
$phase227$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
select public.cr_set_podcast_workspace_role('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000005','reviewer');
do $phase227$
declare v_review jsonb;
begin
  v_review:=public.cr_request_episode_draft_review('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005',1);
  if v_review->>'status'<>'pending' then raise exception 'Manager review request did not become pending.'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
  if not private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'review_assigned') then raise exception 'Reviewer permission missing.'; end if;
  perform public.cr_decide_episode_draft_review((v_review->>'review_id')::uuid,'approved','Looks good');
end;
$phase227$;
rollback;
