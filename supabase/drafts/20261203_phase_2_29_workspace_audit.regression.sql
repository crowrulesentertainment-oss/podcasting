\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $phase229$
declare
  v_summary jsonb;
  v_events jsonb;
  v_event_count integer;
  v_cursor jsonb;
begin
  perform public.cr_set_podcast_workspace_role(
    '00000000-0000-0000-0000-000000000010',
    '00000000-0000-0000-0000-000000000005','reviewer');
  perform public.cr_create_podcast_workspace_invitation(
    '00000000-0000-0000-0000-000000000010','audit.invitee@example.test','viewer');

  v_summary:=public.cr_get_podcast_workspace_access_review('00000000-0000-0000-0000-000000000010');
  if (v_summary->>'member_count')::integer<3 then raise exception 'Access review member count is incorrect.'; end if;
  if (v_summary->>'manager_count')::integer<2 then raise exception 'Access review manager count is incorrect.'; end if;
  if (v_summary->>'pending_invitation_count')::integer<>1 then raise exception 'Pending invitation count is incorrect.'; end if;
  if (v_summary->>'role_change_count')::integer<1 then raise exception 'Role change count is missing.'; end if;
  if not exists(select 1 from jsonb_array_elements(v_summary->'members') m
    where m->>'user_id'='00000000-0000-0000-0000-000000000005'
      and m->>'workspace_role'='reviewer') then
    raise exception 'Access review does not show updated member role.';
  end if;

  v_events:=public.cr_list_podcast_workspace_audit_events(
    '00000000-0000-0000-0000-000000000010',null,null,null,100);
  if not exists(select 1 from jsonb_array_elements(v_events) e where e->>'event_type'='role_changed') then
    raise exception 'Role change missing from combined audit timeline.';
  end if;
  if not exists(select 1 from jsonb_array_elements(v_events) e
    where e->>'event_type'='invited' and e->>'target_email'='audit.invitee@example.test') then
    raise exception 'Invitation event or invited email missing from combined audit timeline.';
  end if;
  if jsonb_array_length(public.cr_list_podcast_workspace_audit_events(
    '00000000-0000-0000-0000-000000000010',null,null,'role_changed',100))<1 then
    raise exception 'Audit event filter did not return role changes.';
  end if;
  if jsonb_array_length(public.cr_list_podcast_workspace_audit_events(
    '00000000-0000-0000-0000-000000000010',null,null,null,1))<>1 then
    raise exception 'Audit page size limit was not applied.';
  end if;
  v_events:=public.cr_list_podcast_workspace_audit_events(
    '00000000-0000-0000-0000-000000000010',null,null,null,1);
  v_cursor:=v_events->0;
  v_events:=public.cr_list_podcast_workspace_audit_events(
    '00000000-0000-0000-0000-000000000010',
    (v_cursor->>'created_at')::timestamptz,v_cursor->>'event_key',null,1);
  if jsonb_array_length(v_events)<>1 or (v_events->0->>'event_key')=(v_cursor->>'event_key') then
    raise exception 'Audit cursor did not advance to the next event.';
  end if;
  begin
    perform public.cr_list_podcast_workspace_audit_events(
      '00000000-0000-0000-0000-000000000010',null,null,'invalid',25);
    raise exception 'Unsupported audit filter unexpectedly accepted.';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cr_list_podcast_workspace_audit_events(
      '00000000-0000-0000-0000-000000000010',now(),null,null,25);
    raise exception 'Incomplete audit cursor unexpectedly accepted.';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cr_get_podcast_workspace_access_review('00000000-0000-0000-0000-000000000018');
    raise exception 'Manager read access review for another creator podcast.';
  exception when insufficient_privilege then null; end;
end;
$phase229$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $phase229$
begin
  begin
    perform public.cr_get_podcast_workspace_access_review('00000000-0000-0000-0000-000000000010');
    raise exception 'Non-manager read access review unexpectedly succeeded.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cr_list_podcast_workspace_audit_events(
      '00000000-0000-0000-0000-000000000010',null,null,null,25);
    raise exception 'Non-manager read audit history unexpectedly succeeded.';
  exception when insufficient_privilege then null; end;
end;
$phase229$;
rollback;
