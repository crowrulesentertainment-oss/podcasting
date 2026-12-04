\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $phase226$
declare v jsonb; v_count integer;
begin
  v:=public.cr_list_podcast_workspace_roles('00000000-0000-0000-0000-000000000010');
  if jsonb_array_length(v)<>3 then raise exception 'Expected three current team members in role list.'; end if;
  v:=public.cr_set_podcast_workspace_role(
    '00000000-0000-0000-0000-000000000010',
    '00000000-0000-0000-0000-000000000005','reviewer');
  if v->>'workspace_role'<>'reviewer' or v->>'updated'<>'true' then
    raise exception 'Manager role assignment did not persist.';
  end if;
  if (select count(*) from private.cr_podcast_workspace_role_events
      where podcast_id='00000000-0000-0000-0000-000000000010'
        and target_user_id='00000000-0000-0000-0000-000000000005'
        and to_role='reviewer')<>1 then
    raise exception 'Role assignment audit event missing.';
  end if;
  v:=public.cr_set_podcast_workspace_role(
    '00000000-0000-0000-0000-000000000010',
    '00000000-0000-0000-0000-000000000005','viewer');
  if v->>'updated'<>'true' then raise exception 'Role update did not report change.'; end if;
  if (select count(*) from private.cr_podcast_workspace_role_events
      where target_user_id='00000000-0000-0000-0000-000000000005')<>2 then
    raise exception 'Role change history was not retained.';
  end if;
  begin
    perform public.cr_set_podcast_workspace_role(
      '00000000-0000-0000-0000-000000000010',
      '00000000-0000-0000-0000-000000000004','viewer');
    raise exception 'Expected legacy manager protection.';
  exception when insufficient_privilege then null; end;
end;
$phase226$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
do $phase226$
begin
  begin
    perform public.cr_set_podcast_workspace_role(
      '00000000-0000-0000-0000-000000000010',
      '00000000-0000-0000-0000-000000000004','viewer');
    raise exception 'Expected non-manager role assignment denial.';
  exception when insufficient_privilege then null; end;
end;
$phase226$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $phase226$
begin
  begin
    perform public.cr_list_podcast_workspace_roles('00000000-0000-0000-0000-000000000010');
    raise exception 'Expected outsider role listing denial.';
  exception when insufficient_privilege then null; end;
end;
$phase226$;
rollback;
