\set ON_ERROR_STOP on
begin;
-- Manager creates an invitation for an existing registered user who is not yet a team member.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $phase228$
declare v_invite jsonb; v_token uuid; v_id uuid; v_list jsonb; v_task jsonb; v_task_id uuid;
begin
  v_invite:=public.cr_create_podcast_workspace_invitation(
    '00000000-0000-0000-0000-000000000010','new.editor@example.test','editor');
  v_token:=(v_invite->>'invitation_token')::uuid;
  v_id:=(v_invite->>'invitation_id')::uuid;
  if v_invite->>'status'<>'pending' or v_invite->>'workspace_role'<>'editor' then raise exception 'Invitation details incorrect.'; end if;
  v_list:=public.cr_list_podcast_workspace_invitations('00000000-0000-0000-0000-000000000010');
  if not exists(select 1 from jsonb_array_elements(v_list) i where i->>'invitation_id'=v_id::text) then raise exception 'Manager cannot list invitation.'; end if;
  -- A duplicate pending invite is rejected.
  begin
    perform public.cr_create_podcast_workspace_invitation('00000000-0000-0000-0000-000000000010','new.editor@example.test','viewer');
    raise exception 'Duplicate invitation unexpectedly succeeded.';
  exception when unique_violation then null; end;
  -- Another signed-in account cannot accept the invite.
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
  begin
    perform public.cr_accept_podcast_workspace_invitation(v_token);
    raise exception 'Wrong email accepted the invitation.';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
  perform public.cr_accept_podcast_workspace_invitation(v_token);
  if not private.cr_is_podcast_team_member('00000000-0000-0000-0000-000000000010',auth.uid()) then raise exception 'Accepted invitation did not add membership.'; end if;
  if not private.cr_podcast_workspace_has_permission('00000000-0000-0000-0000-000000000010',auth.uid(),'edit_draft') then raise exception 'Accepted Editor role not applied.'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
  v_list:=public.cr_list_podcast_workspace_invitations('00000000-0000-0000-0000-000000000010');
  if not exists(select 1 from jsonb_array_elements(v_list) i where i->>'invitation_id'=v_id::text and i->>'status'='accepted') then raise exception 'Accepted invitation state not retained.'; end if;
  v_task:=public.cr_create_episode_production_task(
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000006',
    'Reassign before revocation','','editorial','normal',null,null);
  v_task_id:=(v_task->>'task_id')::uuid;
  begin
    perform public.cr_revoke_podcast_workspace_member('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000006');
    raise exception 'Member with an open task was unexpectedly revoked.';
  exception when object_not_in_prerequisite_state then null; end;
  update private.cr_episode_production_tasks set status='completed'
    where id=v_task_id;
  perform public.cr_revoke_podcast_workspace_member('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000006');
  if private.cr_is_podcast_team_member('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000006') then raise exception 'Revoked member still has workspace access.'; end if;
  if exists(select 1 from private.cr_podcast_workspace_roles where podcast_id='00000000-0000-0000-0000-000000000010' and user_id='00000000-0000-0000-0000-000000000006') then raise exception 'Revoked member role remained.'; end if;
  if not exists(select 1 from private.cr_podcast_workspace_membership_events where target_user_id='00000000-0000-0000-0000-000000000006' and event_type='member_revoked') then raise exception 'Revocation audit event missing.'; end if;
end;
$phase228$;

-- Cancellation invalidates an unused invitation.
do $phase228$
declare v_invite jsonb; v_token uuid; v_id uuid;
begin
  v_invite:=public.cr_create_podcast_workspace_invitation('00000000-0000-0000-0000-000000000010','cancel.me@example.test','viewer');
  v_token:=(v_invite->>'invitation_token')::uuid; v_id:=(v_invite->>'invitation_id')::uuid;
  perform public.cr_cancel_podcast_workspace_invitation('00000000-0000-0000-0000-000000000010',v_id);
  begin
    perform public.cr_accept_podcast_workspace_invitation(v_token);
    raise exception 'Cancelled invitation unexpectedly accepted.';
  exception when insufficient_privilege then null; end;
end;
$phase228$;

-- Expired invitation cannot be accepted even by the matching email account.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $phase228$
declare v_invite jsonb; v_token uuid; v_id uuid; v_list jsonb;
begin
  v_invite:=public.cr_create_podcast_workspace_invitation(
    '00000000-0000-0000-0000-000000000010','new.editor@example.test','editor');
  v_token:=(v_invite->>'invitation_token')::uuid;
  v_id:=(v_invite->>'invitation_id')::uuid;
  update private.cr_podcast_workspace_invitations
    set expires_at=now()-interval '1 minute' where id=v_id;
  v_list:=public.cr_list_podcast_workspace_invitations('00000000-0000-0000-0000-000000000010');
  if not exists(select 1 from jsonb_array_elements(v_list) i
    where i->>'invitation_id'=v_id::text and i->>'status'='expired') then
    raise exception 'Expired invitation was not labelled expired in manager list.';
  end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
  begin
    perform public.cr_accept_podcast_workspace_invitation(v_token);
    raise exception 'Expired invitation unexpectedly accepted.';
  exception when insufficient_privilege then null; end;
end;
$phase228$;

-- Non-manager cannot invite, list, cancel, or revoke.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $phase228$
begin
  begin perform public.cr_create_podcast_workspace_invitation('00000000-0000-0000-0000-000000000010','nope@example.test','viewer'); raise exception 'Non-manager invite succeeded.'; exception when insufficient_privilege then null; end;
  begin perform public.cr_list_podcast_workspace_invitations('00000000-0000-0000-0000-000000000010'); raise exception 'Non-manager list succeeded.'; exception when insufficient_privilege then null; end;
  begin perform public.cr_revoke_podcast_workspace_member('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000006'); raise exception 'Non-manager revoke succeeded.'; exception when insufficient_privilege then null; end;
end;
$phase228$;
rollback;
