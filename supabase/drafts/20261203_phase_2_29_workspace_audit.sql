-- Phase 2.29 — manager audit dashboard and periodic access-review snapshot.
-- DRAFT ONLY. Apply after Phase 2.28 in disposable PostgreSQL CI.
begin;

create or replace function public.cr_list_podcast_workspace_audit_events(
  p_podcast_id uuid,
  p_before_created_at timestamptz default null,
  p_before_event_key text default null,
  p_event_type text default null,
  p_limit integer default 25
)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog
as $function$
declare
  v_actor uuid:=auth.uid();
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  if p_podcast_id is null or not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only a podcast owner or legacy manager may review workspace audit history.'
      using errcode='42501';
  end if;
  if (p_before_created_at is null)<>(p_before_event_key is null) then
    raise exception 'Both audit cursor values must be supplied together.' using errcode='22023';
  end if;
  if p_limit is null or p_limit<1 or p_limit>100 then
    raise exception 'Audit page size must be between 1 and 100.' using errcode='22023';
  end if;
  if p_event_type is not null and p_event_type not in (
    'invited','accepted','invitation_cancelled','member_revoked','role_changed'
  ) then
    raise exception 'Unsupported audit event filter.' using errcode='22023';
  end if;

  with combined as (
    select
      'membership:'||e.id::text as event_key,
      e.created_at,e.event_type,e.actor_user_id,e.target_user_id,
      null::text as from_role,e.workspace_role as to_role,
      e.invitation_id,coalesce(i.email,u.email) as target_email
    from private.cr_podcast_workspace_membership_events e
    left join private.cr_podcast_workspace_invitations i on i.id=e.invitation_id
    left join auth.users u on u.id=e.target_user_id
    where e.podcast_id=p_podcast_id
    union all
    select
      'role:'||r.id::text as event_key,
      r.created_at,'role_changed'::text as event_type,r.actor_user_id,r.target_user_id,
      r.from_role,r.to_role,null::uuid as invitation_id,u.email as target_email
    from private.cr_podcast_workspace_role_events r
    left join auth.users u on u.id=r.target_user_id
    where r.podcast_id=p_podcast_id
  ), filtered as (
    select c.* from combined c
    where (p_event_type is null or c.event_type=p_event_type)
      and (p_before_created_at is null
        or c.created_at<p_before_created_at
        or (c.created_at=p_before_created_at and c.event_key<p_before_event_key))
  ), page as (
    select * from filtered
    order by created_at desc,event_key desc
    limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'event_key',event_key,'created_at',created_at,'event_type',event_type,
    'actor_user_id',actor_user_id,'target_user_id',target_user_id,
    'from_role',from_role,'to_role',to_role,'invitation_id',invitation_id,
    'target_email',target_email
  ) order by created_at desc,event_key desc),'[]'::jsonb)
  into v_result from page;
  return v_result;
end;
$function$;

create or replace function public.cr_get_podcast_workspace_access_review(p_podcast_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=pg_catalog
as $function$
declare
  v_actor uuid:=auth.uid();
  v_members jsonb;
  v_summary jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required.' using errcode='42501';
  end if;
  if p_podcast_id is null or not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only a podcast owner or legacy manager may review workspace access.'
      using errcode='42501';
  end if;

  with roles as (
    select value as member
    from jsonb_array_elements(public.cr_list_podcast_workspace_roles(p_podcast_id))
  ), enriched as (
    select
      r.member->>'user_id' as user_id,
      r.member->>'display_name' as display_name,
      r.member->>'workspace_role' as workspace_role,
      coalesce((r.member->>'is_manager')::boolean,false) as is_manager,
      r.member->>'role_source' as role_source,
      (select count(*) from private.cr_episode_production_tasks t
        join public.podcast_episodes e on e.id=t.episode_id
        where e.podcast_id=p_podcast_id
          and t.assigned_to=(r.member->>'user_id')::uuid
          and t.status not in ('completed','cancelled')) as open_task_count,
      (select count(*) from private.cr_episode_draft_reviews d
        join public.podcast_episodes e on e.id=d.episode_id
        where e.podcast_id=p_podcast_id
          and d.reviewer_user_id=(r.member->>'user_id')::uuid
          and d.status in ('pending','changes_requested')) as pending_review_count,
      greatest(
        (select max(m.created_at) from private.cr_podcast_workspace_membership_events m
          where m.podcast_id=p_podcast_id
            and m.target_user_id=(r.member->>'user_id')::uuid),
        (select max(re.created_at) from private.cr_podcast_workspace_role_events re
          where re.podcast_id=p_podcast_id
            and re.target_user_id=(r.member->>'user_id')::uuid)
      ) as last_access_event_at
    from roles r
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',user_id,'display_name',display_name,'workspace_role',workspace_role,
    'is_manager',is_manager,'role_source',role_source,
    'open_task_count',open_task_count,'pending_review_count',pending_review_count,
    'last_access_event_at',last_access_event_at
  ) order by is_manager desc,display_name),'[]'::jsonb)
  into v_members from enriched;

  select jsonb_build_object(
    'member_count',(select jsonb_array_length(v_members)),
    'manager_count',(select count(*) from jsonb_array_elements(v_members) m where (m->>'is_manager')::boolean),
    'pending_invitation_count',(select count(*) from private.cr_podcast_workspace_invitations i
      where i.podcast_id=p_podcast_id and i.status='pending' and i.expires_at>now()),
    'expired_invitation_count',(select count(*) from private.cr_podcast_workspace_invitations i
      where i.podcast_id=p_podcast_id and i.status='pending' and i.expires_at<=now()),
    'open_task_count',(select coalesce(sum((m->>'open_task_count')::bigint),0) from jsonb_array_elements(v_members) m),
    'pending_review_count',(select coalesce(sum((m->>'pending_review_count')::bigint),0) from jsonb_array_elements(v_members) m),
    'role_change_count',(select count(*) from private.cr_podcast_workspace_role_events r where r.podcast_id=p_podcast_id),
    'membership_event_count',(select count(*) from private.cr_podcast_workspace_membership_events e where e.podcast_id=p_podcast_id)
  ) into v_summary;

  return v_summary || jsonb_build_object('members',v_members,'generated_at',now());
end;
$function$;

alter function public.cr_list_podcast_workspace_audit_events(uuid,timestamptz,text,text,integer) owner to postgres;
alter function public.cr_get_podcast_workspace_access_review(uuid) owner to postgres;
revoke all on function public.cr_list_podcast_workspace_audit_events(uuid,timestamptz,text,text,integer) from public,anon;
revoke all on function public.cr_get_podcast_workspace_access_review(uuid) from public,anon;
grant execute on function public.cr_list_podcast_workspace_audit_events(uuid,timestamptz,text,text,integer) to authenticated;
grant execute on function public.cr_get_podcast_workspace_access_review(uuid) to authenticated;
commit;
