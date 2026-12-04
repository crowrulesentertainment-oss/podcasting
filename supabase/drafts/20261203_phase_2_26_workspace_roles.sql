-- Phase 2.26 — podcast workspace role administration and audit history.
-- DRAFT ONLY. This does not change legacy task/review authorization or production.
begin;

create table if not exists private.cr_podcast_workspace_roles (
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_role text not null check (workspace_role in ('producer','editor','reviewer','viewer')),
  assigned_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(podcast_id,user_id)
);
create index if not exists cr_podcast_workspace_roles_user_idx
  on private.cr_podcast_workspace_roles(user_id,podcast_id);

create table if not exists private.cr_podcast_workspace_role_events (
  id bigint generated always as identity primary key,
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  target_user_id uuid not null references auth.users(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  from_role text,
  to_role text not null check (to_role in ('producer','editor','reviewer','viewer')),
  created_at timestamptz not null default now()
);
create index if not exists cr_podcast_workspace_role_events_recent_idx
  on private.cr_podcast_workspace_role_events(podcast_id,created_at desc,id desc);

alter table private.cr_podcast_workspace_roles enable row level security;
alter table private.cr_podcast_workspace_role_events enable row level security;
revoke all on table private.cr_podcast_workspace_roles from public,anon,authenticated;
revoke all on table private.cr_podcast_workspace_role_events from public,anon,authenticated;

-- Owner/manager status remains derived from the existing production helper.
-- Unassigned current team members retain the compatibility default "editor".
create or replace function public.cr_list_podcast_workspace_roles(p_podcast_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_podcast_id is null or not private.cr_is_podcast_team_member(p_podcast_id,v_user_id) then
    raise exception 'Only current podcast team members may view workspace roles.' using errcode='42501';
  end if;
  with team_candidates as (
    select pc.user_id,pc.member_id from public.podcast_creators pc
      where pc.podcast_id=p_podcast_id and pc.user_id is not null
    union all
    select m.user_id,c.member_id from public.podcasts p
      join public.creators c on c.id=p.creator_id and coalesce(c.is_active,true)=true
      join public.members m on m.id=c.member_id
      where p.id=p_podcast_id and m.user_id is not null
  ), team as (
    select tc.user_id,coalesce(max(nullif(c.name,'')),'Team member') as display_name
    from team_candidates tc
    left join public.creators c on c.member_id=tc.member_id
      and coalesce(c.is_active,true)=true
    group by tc.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',t.user_id,'display_name',t.display_name,
    'is_manager',(exists(select 1 from public.podcast_creators pc2 where pc2.podcast_id=p_podcast_id and pc2.user_id=t.user_id and pc2.can_manage=true)
      or exists(select 1 from public.podcasts p2 join public.creators c2 on c2.id=p2.creator_id and coalesce(c2.is_active,true)=true join public.members m2 on m2.id=c2.member_id where p2.id=p_podcast_id and m2.user_id=t.user_id)),
    'workspace_role',case
      when (exists(select 1 from public.podcast_creators pc2 where pc2.podcast_id=p_podcast_id and pc2.user_id=t.user_id and pc2.can_manage=true)
        or exists(select 1 from public.podcasts p2 join public.creators c2 on c2.id=p2.creator_id and coalesce(c2.is_active,true)=true join public.members m2 on m2.id=c2.member_id where p2.id=p_podcast_id and m2.user_id=t.user_id)) then 'manager'
      else coalesce(r.workspace_role,'editor')
    end,
    'role_source',case when r.user_id is null then 'compatibility_default' else 'assigned' end
  ) order by t.user_id),'[]'::jsonb)
  into v_result
  from team t
  left join private.cr_podcast_workspace_roles r
    on r.podcast_id=p_podcast_id and r.user_id=t.user_id;
  return v_result;
end;
$function$;

create or replace function public.cr_set_podcast_workspace_role(
  p_podcast_id uuid,p_target_user_id uuid,p_workspace_role text
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_user_id uuid:=auth.uid();
  v_previous text;
  v_manager boolean;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_podcast_id is null or p_target_user_id is null
     or p_workspace_role is null
     or p_workspace_role not in ('producer','editor','reviewer','viewer') then
    raise exception 'Choose a valid podcast, team member, and workspace role.' using errcode='22023';
  end if;
  if not private.can_manage_podcast(p_podcast_id) then
    raise exception 'Only the podcast owner or a legacy manager may administer workspace roles.' using errcode='42501';
  end if;
  if not private.cr_is_podcast_team_member(p_podcast_id,p_target_user_id) then
    raise exception 'Workspace roles can only be assigned to current podcast team members.' using errcode='42501';
  end if;
  -- A manager is never demoted or shadowed by a workspace role assignment.
  v_manager:=exists(select 1 from public.podcast_creators pc
      where pc.podcast_id=p_podcast_id and pc.user_id=p_target_user_id and pc.can_manage=true)
    or exists(select 1 from public.podcasts p join public.creators c on c.id=p.creator_id
      and coalesce(c.is_active,true)=true join public.members m on m.id=c.member_id
      where p.id=p_podcast_id and m.user_id=p_target_user_id);
  if v_manager then
    raise exception 'Legacy managers retain their existing manager permissions and cannot be changed here.' using errcode='42501';
  end if;
  select workspace_role into v_previous from private.cr_podcast_workspace_roles
    where podcast_id=p_podcast_id and user_id=p_target_user_id for update;
  insert into private.cr_podcast_workspace_roles(
    podcast_id,user_id,workspace_role,assigned_by,updated_by
  ) values(p_podcast_id,p_target_user_id,p_workspace_role,v_user_id,v_user_id)
  on conflict(podcast_id,user_id) do update set
    workspace_role=excluded.workspace_role,updated_by=v_user_id,updated_at=now();
  if v_previous is distinct from p_workspace_role then
    insert into private.cr_podcast_workspace_role_events(
      podcast_id,target_user_id,actor_user_id,from_role,to_role
    ) values(p_podcast_id,p_target_user_id,v_user_id,coalesce(v_previous,'editor'),p_workspace_role);
  end if;
  return jsonb_build_object('podcast_id',p_podcast_id,'user_id',p_target_user_id,
    'workspace_role',p_workspace_role,'updated',v_previous is distinct from p_workspace_role);
end;
$function$;

alter table private.cr_podcast_workspace_roles owner to postgres;
alter table private.cr_podcast_workspace_role_events owner to postgres;
alter function public.cr_list_podcast_workspace_roles(uuid) owner to postgres;
alter function public.cr_set_podcast_workspace_role(uuid,uuid,text) owner to postgres;
revoke all on function public.cr_list_podcast_workspace_roles(uuid) from public,anon;
revoke all on function public.cr_set_podcast_workspace_role(uuid,uuid,text) from public,anon;
grant execute on function public.cr_list_podcast_workspace_roles(uuid) to authenticated;
grant execute on function public.cr_set_podcast_workspace_role(uuid,uuid,text) to authenticated;
commit;
