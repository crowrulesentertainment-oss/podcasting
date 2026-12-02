-- Phase 5.15: transparent community report outcomes and one-time appeals.
alter table public.community_reports
  add column if not exists resolution_summary text,
  add column if not exists appeal_message text,
  add column if not exists appeal_requested_at timestamptz;

alter table public.community_reports
  add constraint community_reports_resolution_summary_length
    check (resolution_summary is null or char_length(resolution_summary) <= 1000),
  add constraint community_reports_appeal_message_length
    check (appeal_message is null or char_length(appeal_message) between 10 and 1000);

create or replace function private.moderate_community_report(
  p_report_id uuid, p_action text, p_resolution_summary text
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_report public.community_reports%rowtype;
  v_summary text := nullif(btrim(p_resolution_summary), '');
begin
  if auth.uid() is null or not coalesce(private.cr_platform_is_admin_lookup(), false) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_action is null or p_action not in ('review','hide','restore','dismiss') then
    raise exception 'Unsupported moderation action' using errcode='22023';
  end if;
  if v_summary is not null and char_length(v_summary) > 1000 then
    raise exception 'Resolution summary must be 1,000 characters or fewer' using errcode='22023';
  end if;
  select * into v_report from public.community_reports where id=p_report_id for update;
  if not found then raise exception 'Report not found' using errcode='P0002'; end if;
  if p_action in ('hide','restore') then
    update public.cr_podcast_activity_v5 set is_public=(p_action='restore')
     where id=v_report.target_id
       and ((v_report.target_type='post' and activity_type='community_post')
         or (v_report.target_type='comment' and activity_type='community_comment'));
    if not found then raise exception 'Reported community content was not found' using errcode='P0002'; end if;
  end if;
  update public.community_reports set
    status=case when p_action='dismiss' then 'dismissed' when p_action='review' then 'reviewing' else 'resolved' end,
    resolution_summary=case
      when p_action='review' then resolution_summary
      when v_summary is not null then v_summary
      when p_action='hide' then 'The reported content was removed from public view after review.'
      when p_action='restore' then 'The reported content was reviewed and restored.'
      when p_action='dismiss' then 'The report was reviewed and no content action was taken.'
      else resolution_summary end
   where id=p_report_id;
  return jsonb_build_object('success',true,'report_id',p_report_id,'action',p_action);
end;
$function$;

create or replace function public.moderate_community_report(
  p_report_id uuid, p_action text, p_resolution_summary text
)
returns jsonb language sql set search_path to ''
as $function$ select private.moderate_community_report(p_report_id,p_action,p_resolution_summary); $function$;

create or replace function private.request_community_report_appeal(p_report_id uuid,p_message text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_report public.community_reports%rowtype;
  v_message text := btrim(coalesce(p_message,''));
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if char_length(v_message)<10 or char_length(v_message)>1000 then
    raise exception 'Appeal message must be between 10 and 1,000 characters' using errcode='22023';
  end if;
  select * into v_report from public.community_reports
   where id=p_report_id and reporter_id=(select auth.uid()) for update;
  if not found then raise exception 'Report not found' using errcode='P0002'; end if;
  if v_report.status not in ('resolved','dismissed') then
    raise exception 'Only closed reports can be appealed' using errcode='22023';
  end if;
  if v_report.appeal_requested_at is not null then
    raise exception 'An appeal has already been submitted for this report' using errcode='22023';
  end if;
  update public.community_reports set status='reviewing',appeal_message=v_message,appeal_requested_at=now() where id=p_report_id;
  return jsonb_build_object('success',true,'report_id',p_report_id,'status','reviewing');
end;
$function$;

create or replace function public.request_community_report_appeal(p_report_id uuid,p_message text)
returns jsonb language sql set search_path to ''
as $function$ select private.request_community_report_appeal(p_report_id,p_message); $function$;
