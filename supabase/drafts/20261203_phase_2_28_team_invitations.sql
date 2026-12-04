-- Phase 2.28 — invitation, membership lifecycle, and secure access revocation.
-- DRAFT ONLY. Apply after Phases 2.26 and 2.27 in disposable PostgreSQL CI.
begin;

create table if not exists private.cr_podcast_workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  email text not null,
  workspace_role text not null check (workspace_role in ('producer','editor','reviewer','viewer')),
  invitation_token uuid not null unique default gen_random_uuid(),
  invited_by uuid not null references auth.users(id),
  accepted_by uuid references auth.users(id),
  status text not null default 'pending' check (status in ('pending','accepted','cancelled')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '7 days'),
  accepted_at timestamptz,
  cancelled_at timestamptz,
  check (email=lower(btrim(email)))
);
create index if not exists cr_podcast_workspace_invitations_recent_idx
  on private.cr_podcast_workspace_invitations(podcast_id,created_at desc);
create index if not exists cr_podcast_workspace_invitations_pending_email_idx
  on private.cr_podcast_workspace_invitations(podcast_id,email) where status='pending';

create table if not exists private.cr_podcast_workspace_membership_events (
  id bigint generated always as identity primary key,
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  target_user_id uuid references auth.users(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('invited','accepted','invitation_cancelled','member_revoked')),
  workspace_role text check (workspace_role in ('producer','editor','reviewer','viewer')),
  invitation_id uuid references private.cr_podcast_workspace_invitations(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists cr_podcast_workspace_membership_events_recent_idx
  on private.cr_podcast_workspace_membership_events(podcast_id,created_at desc,id desc);

alter table private.cr_podcast_workspace_invitations enable row level security;
alter table private.cr_podcast_workspace_membership_events enable row level security;
revoke all on table private.cr_podcast_workspace_invitations from public,anon,authenticated;
revoke all on table private.cr_podcast_workspace_membership_events from public,anon,authenticated;

create or replace function public.cr_create_podcast_workspace_invitation(
  p_podcast_id uuid,p_email text,p_workspace_role text
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_actor uuid:=auth.uid();
  v_email text:=lower(btrim(coalesce(p_email,'')));
  v_invitation private.cr_podcast_workspace_invitations%rowtype;
  v_target uuid;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_podcast_id is null or v_email='' or length(v_email)>320
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or p_workspace_role is null or p_workspace_role not in ('producer','editor','reviewer','viewer') then
    raise exception 'Enter a valid email address and workspace role.' using errcode='22023';
  end if;
  if not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only a podcast owner or legacy manager may invite team members.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_podcast_id::text || ':' || v_email,0));
  select u.id into v_target from auth.users u where lower(u.email)=v_email limit 1;
  if v_target is not null and private.cr_is_podcast_team_member(p_podcast_id,v_target) then
    raise exception 'This account is already a podcast team member.' using errcode='23505';
  end if;
  if exists(select 1 from private.cr_podcast_workspace_invitations i
    where i.podcast_id=p_podcast_id and i.email=v_email and i.status='pending' and i.expires_at>now()) then
    raise exception 'A pending invitation already exists for this email.' using errcode='23505';
  end if;
  insert into private.cr_podcast_workspace_invitations(podcast_id,email,workspace_role,invited_by)
    values(p_podcast_id,v_email,p_workspace_role,v_actor) returning * into v_invitation;
  insert into private.cr_podcast_workspace_membership_events(
    podcast_id,target_user_id,actor_user_id,event_type,workspace_role,invitation_id
  ) values(p_podcast_id,coalesce(v_target,v_actor),v_actor,'invited',p_workspace_role,v_invitation.id);
  return jsonb_build_object('invitation_id',v_invitation.id,'email',v_email,
    'workspace_role',p_workspace_role,'invitation_token',v_invitation.invitation_token,
    'expires_at',v_invitation.expires_at,'status','pending');
end;
$function$;

create or replace function public.cr_list_podcast_workspace_invitations(p_podcast_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_podcast_id is null or not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only a podcast owner or legacy manager may view invitations.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'invitation_id',i.id,'email',i.email,'workspace_role',i.workspace_role,
    'status',case when i.status='pending' and i.expires_at<=now() then 'expired' else i.status end,
    'created_at',i.created_at,'expires_at',i.expires_at,
    'accepted_at',i.accepted_at,'cancelled_at',i.cancelled_at
  ) order by i.created_at desc),'[]'::jsonb)
  into v_result from private.cr_podcast_workspace_invitations i where i.podcast_id=p_podcast_id;
  return v_result;
end;
$function$;

create or replace function public.cr_cancel_podcast_workspace_invitation(
  p_podcast_id uuid,p_invitation_id uuid
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_actor uuid:=auth.uid(); v_row private.cr_podcast_workspace_invitations%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only a podcast owner or legacy manager may cancel invitations.' using errcode='42501';
  end if;
  select * into v_row from private.cr_podcast_workspace_invitations
    where id=p_invitation_id and podcast_id=p_podcast_id for update;
  if not found then raise exception 'Invitation not found.' using errcode='P0002'; end if;
  if v_row.status<>'pending' or v_row.expires_at<=now() then
    raise exception 'Only a pending, unexpired invitation can be cancelled.' using errcode='22023';
  end if;
  update private.cr_podcast_workspace_invitations set status='cancelled',cancelled_at=now()
    where id=v_row.id;
  insert into private.cr_podcast_workspace_membership_events(
    podcast_id,target_user_id,actor_user_id,event_type,workspace_role,invitation_id
  ) select p_podcast_id,coalesce(u.id,v_actor),v_actor,'invitation_cancelled',v_row.workspace_role,v_row.id
    from (select 1) x left join auth.users u on lower(u.email)=v_row.email;
  return jsonb_build_object('invitation_id',v_row.id,'status','cancelled');
end;
$function$;

create or replace function public.cr_accept_podcast_workspace_invitation(p_invitation_token uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_actor uuid:=auth.uid();
  v_email text;
  v_member_id uuid;
  v_invitation private.cr_podcast_workspace_invitations%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select lower(u.email) into v_email from auth.users u where u.id=v_actor;
  if v_email is null then raise exception 'A verified account email is required.' using errcode='42501'; end if;
  select * into v_invitation from private.cr_podcast_workspace_invitations
    where invitation_token=p_invitation_token for update;
  if not found or v_invitation.status<>'pending' or v_invitation.expires_at<=now()
     or v_invitation.email<>v_email then
    raise exception 'This invitation is invalid, expired, cancelled, or belongs to another email address.' using errcode='42501';
  end if;
  if private.cr_is_podcast_team_member(v_invitation.podcast_id,v_actor) then
    raise exception 'This account is already a podcast team member.' using errcode='23505';
  end if;
  select m.id into v_member_id from public.members m where m.user_id=v_actor limit 1;
  if v_member_id is null then
    raise exception 'Complete your CrowRules member profile before accepting a podcast team invitation.' using errcode='23503';
  end if;
  insert into public.podcast_creators(id,podcast_id,user_id,role,can_manage,member_id)
    values(gen_random_uuid(),v_invitation.podcast_id,v_actor,'member',false,v_member_id);
  insert into private.cr_podcast_workspace_roles(
    podcast_id,user_id,workspace_role,assigned_by,updated_by
  ) values(v_invitation.podcast_id,v_actor,v_invitation.workspace_role,v_invitation.invited_by,v_actor)
  on conflict(podcast_id,user_id) do update set
    workspace_role=excluded.workspace_role,updated_by=v_actor,updated_at=now();
  insert into private.cr_podcast_workspace_role_events(
    podcast_id,target_user_id,actor_user_id,from_role,to_role
  ) values(v_invitation.podcast_id,v_actor,v_invitation.invited_by,null,v_invitation.workspace_role);
  update private.cr_podcast_workspace_invitations set
    status='accepted',accepted_by=v_actor,accepted_at=now()
    where id=v_invitation.id;
  insert into private.cr_podcast_workspace_membership_events(
    podcast_id,target_user_id,actor_user_id,event_type,workspace_role,invitation_id
  ) values(v_invitation.podcast_id,v_actor,v_actor,'accepted',v_invitation.workspace_role,v_invitation.id);
  return jsonb_build_object('podcast_id',v_invitation.podcast_id,
    'workspace_role',v_invitation.workspace_role,'status','accepted');
end;
$function$;

create or replace function public.cr_revoke_podcast_workspace_member(
  p_podcast_id uuid,p_target_user_id uuid
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_actor uuid:=auth.uid(); v_member_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_podcast_id is null or p_target_user_id is null or not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only a podcast owner or legacy manager may revoke team access.' using errcode='42501';
  end if;
  if p_target_user_id=v_actor then
    raise exception 'Managers cannot revoke their own access through this workflow.' using errcode='42501';
  end if;
  if exists(select 1 from public.podcasts p join public.creators c on c.id=p.creator_id
      and coalesce(c.is_active,true)=true join public.members m on m.id=c.member_id
      where p.id=p_podcast_id and m.user_id=p_target_user_id)
     or exists(select 1 from public.podcast_creators pc where pc.podcast_id=p_podcast_id
       and pc.user_id=p_target_user_id and pc.can_manage=true) then
    raise exception 'Podcast owners and legacy managers cannot be removed here.' using errcode='42501';
  end if;
  select pc.member_id into v_member_id from public.podcast_creators pc
    where pc.podcast_id=p_podcast_id and pc.user_id=p_target_user_id for update;
  if not found then raise exception 'Current team membership not found.' using errcode='P0002'; end if;
  if exists(
    select 1 from private.cr_episode_production_tasks t
    join public.podcast_episodes e on e.id=t.episode_id
    where e.podcast_id=p_podcast_id and t.assigned_to=p_target_user_id
      and t.status not in ('completed','cancelled')
  ) then
    raise exception 'Reassign or complete this member’s open production tasks before revoking access.'
      using errcode='55000';
  end if;
  if exists(
    select 1 from private.cr_episode_draft_reviews r
    join public.podcast_episodes e on e.id=r.episode_id
    where e.podcast_id=p_podcast_id and r.reviewer_user_id=p_target_user_id
      and r.status in ('pending','changes_requested')
  ) then
    raise exception 'Resolve or reassign this member’s pending editorial reviews before revoking access.'
      using errcode='55000';
  end if;
  delete from private.cr_episode_production_notifications n
    using private.cr_episode_production_tasks t,public.podcast_episodes e
    where n.task_id=t.id and t.episode_id=e.id and e.podcast_id=p_podcast_id
      and n.recipient_user_id=p_target_user_id;
  delete from public.podcast_creators where podcast_id=p_podcast_id and user_id=p_target_user_id;
  delete from private.cr_podcast_workspace_roles where podcast_id=p_podcast_id and user_id=p_target_user_id;
  insert into private.cr_podcast_workspace_membership_events(
    podcast_id,target_user_id,actor_user_id,event_type
  ) values(p_podcast_id,p_target_user_id,v_actor,'member_revoked');
  return jsonb_build_object('podcast_id',p_podcast_id,'user_id',p_target_user_id,'revoked',true);
end;
$function$;

alter table private.cr_podcast_workspace_invitations owner to postgres;
alter table private.cr_podcast_workspace_membership_events owner to postgres;
alter function public.cr_create_podcast_workspace_invitation(uuid,text,text) owner to postgres;
alter function public.cr_list_podcast_workspace_invitations(uuid) owner to postgres;
alter function public.cr_cancel_podcast_workspace_invitation(uuid,uuid) owner to postgres;
alter function public.cr_accept_podcast_workspace_invitation(uuid) owner to postgres;
alter function public.cr_revoke_podcast_workspace_member(uuid,uuid) owner to postgres;

revoke all on function public.cr_create_podcast_workspace_invitation(uuid,text,text) from public,anon;
revoke all on function public.cr_list_podcast_workspace_invitations(uuid) from public,anon;
revoke all on function public.cr_cancel_podcast_workspace_invitation(uuid,uuid) from public,anon;
revoke all on function public.cr_accept_podcast_workspace_invitation(uuid) from public,anon;
revoke all on function public.cr_revoke_podcast_workspace_member(uuid,uuid) from public,anon;
grant execute on function public.cr_create_podcast_workspace_invitation(uuid,text,text) to authenticated;
grant execute on function public.cr_list_podcast_workspace_invitations(uuid) to authenticated;
grant execute on function public.cr_cancel_podcast_workspace_invitation(uuid,uuid) to authenticated;
grant execute on function public.cr_accept_podcast_workspace_invitation(uuid) to authenticated;
grant execute on function public.cr_revoke_podcast_workspace_member(uuid,uuid) to authenticated;
commit;
