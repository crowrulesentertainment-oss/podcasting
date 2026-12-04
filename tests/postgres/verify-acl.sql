\set ON_ERROR_STOP on
do $$
declare
  save_oid oid := 'public.cr_save_episode_draft(uuid,jsonb,timestamptz,bigint)'::regprocedure;
  get_oid oid := 'public.cr_get_episode_draft(uuid)'::regprocedure;
  delete_oid oid := 'public.cr_delete_episode_draft(uuid)'::regprocedure;
  rebase_oid oid := 'public.cr_rebase_episode_draft(uuid,bigint,timestamptz)'::regprocedure;
  history_oid oid := 'public.cr_list_episode_draft_versions(uuid)'::regprocedure;
  restore_oid oid := 'public.cr_restore_episode_draft_version(uuid,bigint,bigint,timestamptz)'::regprocedure;
  reviewers_oid oid := 'public.cr_list_episode_draft_reviewers(uuid)'::regprocedure;
  request_oid oid := 'public.cr_request_episode_draft_review(uuid,uuid,bigint)'::regprocedure;
  reviews_oid oid := 'public.cr_list_episode_draft_reviews(uuid)'::regprocedure;
  inbox_oid oid := 'public.cr_list_my_episode_draft_reviews()'::regprocedure;
  comment_oid oid := 'public.cr_add_episode_draft_review_comment(uuid,text)'::regprocedure;
  decide_oid oid := 'public.cr_decide_episode_draft_review(uuid,text,text)'::regprocedure;
  cancel_oid oid := 'public.cr_cancel_episode_draft_review(uuid)'::regprocedure;
  list_tasks_oid oid := 'public.cr_list_episode_production_tasks(uuid)'::regprocedure;
  my_tasks_oid oid := 'public.cr_list_my_episode_production_tasks()'::regprocedure;
  create_task_oid oid := 'public.cr_create_episode_production_task(uuid,uuid,text,text,text,text,timestamptz,uuid)'::regprocedure;
  update_task_oid oid := 'public.cr_update_episode_production_task_status(uuid,bigint,text)'::regprocedure;
  reassign_task_oid oid := 'public.cr_reassign_episode_production_task(uuid,bigint,uuid)'::regprocedure;
  list_comments_oid oid := 'public.cr_list_episode_production_task_comments(uuid)'::regprocedure;
  add_comment_oid oid := 'public.cr_add_episode_production_task_comment(uuid,text)'::regprocedure;
  notifications_oid oid := 'public.cr_list_my_episode_production_notifications()'::regprocedure;
  mark_read_oid oid := 'public.cr_mark_episode_production_notification_read(bigint)'::regprocedure;
  all_rpc_oids oid[];
  public_exec boolean;
  function_owner text;
  table_owner text;
begin
  all_rpc_oids := array[save_oid,get_oid,delete_oid,rebase_oid,history_oid,restore_oid,
    reviewers_oid,request_oid,reviews_oid,inbox_oid,comment_oid,decide_oid,cancel_oid,
    list_tasks_oid,my_tasks_oid,create_task_oid,update_task_oid,reassign_task_oid,
    list_comments_oid,add_comment_oid,notifications_oid,mark_read_oid];
  if not has_function_privilege('authenticated', save_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', get_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', delete_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', rebase_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', history_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', restore_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', reviewers_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', request_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', reviews_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', inbox_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', comment_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', decide_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', cancel_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', list_tasks_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', my_tasks_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', create_task_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', update_task_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', reassign_task_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', list_comments_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', add_comment_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', notifications_oid, 'EXECUTE')
     or not has_function_privilege('authenticated', mark_read_oid, 'EXECUTE') then
    raise exception 'Authenticated role must execute all twenty-two RPCs.';
  end if;
  if has_function_privilege('anon', save_oid, 'EXECUTE')
     or has_function_privilege('anon', get_oid, 'EXECUTE')
     or has_function_privilege('anon', delete_oid, 'EXECUTE')
     or has_function_privilege('anon', rebase_oid, 'EXECUTE')
     or has_function_privilege('anon', history_oid, 'EXECUTE')
     or has_function_privilege('anon', restore_oid, 'EXECUTE')
     or has_function_privilege('anon', reviewers_oid, 'EXECUTE')
     or has_function_privilege('anon', request_oid, 'EXECUTE')
     or has_function_privilege('anon', reviews_oid, 'EXECUTE')
     or has_function_privilege('anon', inbox_oid, 'EXECUTE')
     or has_function_privilege('anon', comment_oid, 'EXECUTE')
     or has_function_privilege('anon', decide_oid, 'EXECUTE')
     or has_function_privilege('anon', cancel_oid, 'EXECUTE')
     or has_function_privilege('anon', list_tasks_oid, 'EXECUTE')
     or has_function_privilege('anon', my_tasks_oid, 'EXECUTE')
     or has_function_privilege('anon', create_task_oid, 'EXECUTE')
     or has_function_privilege('anon', update_task_oid, 'EXECUTE')
     or has_function_privilege('anon', reassign_task_oid, 'EXECUTE')
     or has_function_privilege('anon', list_comments_oid, 'EXECUTE')
     or has_function_privilege('anon', add_comment_oid, 'EXECUTE')
     or has_function_privilege('anon', notifications_oid, 'EXECUTE')
     or has_function_privilege('anon', mark_read_oid, 'EXECUTE') then
    raise exception 'Anonymous role must not execute draft RPCs.';
  end if;

  -- PUBLIC is an ACL grantee, not a normal database role. Inspect grantee 0
  -- directly instead of passing the string 'public' to has_function_privilege.
  select exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = any(all_rpc_oids)
      and a.grantee = 0
      and a.privilege_type = 'EXECUTE'
  ) into public_exec;
  if public_exec then
    raise exception 'PUBLIC must not execute draft RPCs.';
  end if;

  if (select count(*) from pg_proc where oid = any(all_rpc_oids) and prosecdef) <> 22 then
    raise exception 'All draft RPCs must be SECURITY DEFINER.';
  end if;
  if exists (select 1 from pg_proc where oid = any(all_rpc_oids) and proconfig is distinct from array['search_path=pg_catalog']) then
    raise exception 'Draft RPC search_path must be pinned to pg_catalog only.';
  end if;
  if exists (select 1 from pg_proc where oid = any(all_rpc_oids) and pg_get_userbyid(proowner) <> 'postgres') then
    raise exception 'Draft RPC owner must be postgres.';
  end if;
  if (select prosecdef from pg_proc where oid='private.cr_is_podcast_team_member(uuid,uuid)'::regprocedure) is distinct from true
     or (select proconfig from pg_proc where oid='private.cr_is_podcast_team_member(uuid,uuid)'::regprocedure) is distinct from array['search_path=pg_catalog']
     or pg_get_userbyid((select proowner from pg_proc where oid='private.cr_is_podcast_team_member(uuid,uuid)'::regprocedure)) <> 'postgres'
     or (select prosecdef from pg_proc where oid='private.cr_supersede_episode_draft_reviews()'::regprocedure) is distinct from true
     or pg_get_userbyid((select proowner from pg_proc where oid='private.cr_supersede_episode_draft_reviews()'::regprocedure)) <> 'postgres'
     or (select prosecdef from pg_proc where oid='private.cr_notify_episode_production_task_event()'::regprocedure) is distinct from true
     or (select proconfig from pg_proc where oid='private.cr_notify_episode_production_task_event()'::regprocedure) is distinct from array['search_path=pg_catalog']
     or pg_get_userbyid((select proowner from pg_proc where oid='private.cr_notify_episode_production_task_event()'::regprocedure)) <> 'postgres'
     or (select prosecdef from pg_proc where oid='private.cr_log_episode_production_task_event()'::regprocedure) is distinct from true
     or (select proconfig from pg_proc where oid='private.cr_log_episode_production_task_event()'::regprocedure) is distinct from array['search_path=pg_catalog']
     or pg_get_userbyid((select proowner from pg_proc where oid='private.cr_log_episode_production_task_event()'::regprocedure)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_drafts'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_draft_versions'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_draft_reviews'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_draft_review_comments'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_production_tasks'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_production_task_events'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_production_task_comments'::regclass)) <> 'postgres'
     or pg_get_userbyid((select relowner from pg_class where oid='private.cr_episode_production_notifications'::regclass)) <> 'postgres' then
    raise exception 'Draft table owner must be postgres.';
  end if;

  if has_table_privilege('authenticated', 'private.cr_episode_drafts', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_drafts', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_drafts', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_drafts', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_drafts', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_versions', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_versions', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_versions', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_versions', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_draft_versions', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_reviews', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_reviews', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_reviews', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_reviews', 'DELETE')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_review_comments', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_review_comments', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_review_comments', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_draft_review_comments', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_draft_reviews', 'SELECT')
     or has_table_privilege('anon', 'private.cr_episode_draft_review_comments', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_tasks', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_tasks', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_tasks', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_production_tasks', 'DELETE')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_events', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_events', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_events', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_events', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_production_tasks', 'SELECT')
     or has_table_privilege('anon', 'private.cr_episode_production_task_events', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_comments', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_comments', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_comments', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_production_task_comments', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_production_task_comments', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_notifications', 'SELECT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_notifications', 'INSERT')
     or has_table_privilege('authenticated', 'private.cr_episode_production_notifications', 'UPDATE')
     or has_table_privilege('authenticated', 'private.cr_episode_production_notifications', 'DELETE')
     or has_table_privilege('anon', 'private.cr_episode_production_notifications', 'SELECT') then
    raise exception 'Client roles must not have direct draft table grants.';
  end if;
  if not (select relrowsecurity from pg_class where oid='private.cr_episode_drafts'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_draft_versions'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_draft_reviews'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_draft_review_comments'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_production_tasks'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_production_task_events'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_production_task_comments'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_production_notifications'::regclass) then
    raise exception 'Draft table RLS must be enabled.';
  end if;
end
$$;


-- Phase 2.25 RPC and private-table access checks.
do $$
declare
  rpc_oids oid[] := array[
    'public.cr_list_episode_production_task_members(uuid)'::regprocedure,
    'public.cr_list_episode_production_activity(uuid,timestamp with time zone,text,integer)'::regprocedure,
    'public.cr_get_my_episode_production_notification_preferences()'::regprocedure,
    'public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean)'::regprocedure,
    'public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[])'::regprocedure,
    'public.cr_list_episode_production_task_comments_with_mentions(uuid)'::regprocedure
  ];
  v_oid oid;
begin
  foreach v_oid in array rpc_oids loop
    if not has_function_privilege('authenticated',v_oid,'EXECUTE')
       or has_function_privilege('anon',v_oid,'EXECUTE')
       or exists (
         select 1 from aclexplode(coalesce(
           (select proacl from pg_proc where oid=v_oid),
           acldefault('f',(select proowner from pg_proc where oid=v_oid))
         )) acl where acl.grantee=0 and acl.privilege_type='EXECUTE'
       ) then
      raise exception 'Phase 2.25 RPC grants are not authenticated-only: %',v_oid::regprocedure;
    end if;
    if (select prosecdef from pg_proc where oid=v_oid) is not true
       or (select proconfig from pg_proc where oid=v_oid) is distinct from array['search_path=pg_catalog'] then
      raise exception 'Phase 2.25 RPC security configuration is invalid: %',v_oid::regprocedure;
    end if;
    if (select r.rolname from pg_proc p join pg_roles r on r.oid=p.proowner where p.oid=v_oid)<>'postgres' then
      raise exception 'Phase 2.25 RPC owner must be postgres: %',v_oid::regprocedure;
    end if;
  end loop;
  if has_table_privilege('authenticated','private.cr_episode_production_task_comment_mentions','SELECT')
     or has_table_privilege('authenticated','private.cr_episode_production_task_comment_mentions','INSERT')
     or has_table_privilege('anon','private.cr_episode_production_task_comment_mentions','SELECT')
     or has_table_privilege('authenticated','private.cr_episode_production_notification_preferences','SELECT')
     or has_table_privilege('authenticated','private.cr_episode_production_notification_preferences','UPDATE')
     or has_table_privilege('anon','private.cr_episode_production_notification_preferences','SELECT') then
    raise exception 'Phase 2.25 private tables must not have client grants.';
  end if;
  if not (select relrowsecurity from pg_class where oid='private.cr_episode_production_task_comment_mentions'::regclass)
     or not (select relrowsecurity from pg_class where oid='private.cr_episode_production_notification_preferences'::regclass) then
    raise exception 'Phase 2.25 private tables must have RLS enabled.';
  end if;
  if (select rolname from pg_roles where oid=(select relowner from pg_class where oid='private.cr_episode_production_task_comment_mentions'::regclass))<>'postgres'
     or (select rolname from pg_roles where oid=(select relowner from pg_class where oid='private.cr_episode_production_notification_preferences'::regclass))<>'postgres' then
    raise exception 'Phase 2.25 private table owner must be postgres.';
  end if;
end
$$;
