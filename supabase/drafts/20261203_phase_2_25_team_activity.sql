-- Phase 2.25 — team activity feed, verified mentions, and per-user notification preferences.
-- DRAFT ONLY. Apply only to a disposable database until separately approved.
begin;

create table if not exists private.cr_episode_production_task_comment_mentions (
  comment_id bigint not null references private.cr_episode_production_task_comments(id) on delete cascade,
  mentioned_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(comment_id,mentioned_user_id)
);
create index if not exists cr_episode_task_comment_mentions_user_idx
  on private.cr_episode_production_task_comment_mentions(mentioned_user_id,created_at desc);

create table if not exists private.cr_episode_production_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  task_assigned boolean not null default true,
  task_reassigned boolean not null default true,
  status_changed boolean not null default true,
  comment_mentioned boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table private.cr_episode_production_task_comment_mentions enable row level security;
alter table private.cr_episode_production_notification_preferences enable row level security;
revoke all on table private.cr_episode_production_task_comment_mentions from public,anon,authenticated;
revoke all on table private.cr_episode_production_notification_preferences from public,anon,authenticated;

alter table private.cr_episode_production_notifications
  drop constraint if exists cr_episode_production_notifications_event_type_check;
alter table private.cr_episode_production_notifications
  add constraint cr_episode_production_notifications_event_type_check
  check (event_type in ('task_assigned','task_reassigned','status_changed','comment_mentioned'));

-- Team members are resolved server-side from current podcast membership, never from client-supplied labels.
create or replace function public.cr_list_episode_production_task_members(p_task_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_podcast_id uuid; v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select e.podcast_id into v_podcast_id
  from private.cr_episode_production_tasks t
  join public.podcast_episodes e on e.id=t.episode_id
  where t.id=p_task_id;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  if not private.cr_is_podcast_team_member(v_podcast_id,v_user_id) then
    raise exception 'Only current podcast team members may view the team list.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id',team.user_id,'display_name',team.display_name
  ) order by team.display_name,team.user_id),'[]'::jsonb)
  into v_result
  from (
    select candidates.user_id,
      coalesce(max(nullif(c.name,'')),'Team member') as display_name
    from (
      select pc.user_id,pc.member_id
      from public.podcast_creators pc where pc.podcast_id=v_podcast_id
      union all
      select m.user_id,c.member_id
      from public.podcasts p
      join public.creators c on c.id=p.creator_id and coalesce(c.is_active,true)=true
      join public.members m on m.id=c.member_id
      where p.id=v_podcast_id
    ) candidates
    left join public.creators c on c.member_id=candidates.member_id
      and coalesce(c.is_active,true)=true
    where candidates.user_id is not null
    group by candidates.user_id
  ) team;
  return v_result;
end;
$function$;

-- A stable, bounded activity stream. Raw event details JSON is deliberately never returned.
create or replace function public.cr_list_episode_production_activity(
  p_podcast_id uuid,
  p_before_created_at timestamptz default null,
  p_before_activity_id text default null,
  p_limit integer default 25
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_podcast_id is null then raise exception 'Podcast is required.' using errcode='22023'; end if;
  if not private.cr_is_podcast_team_member(p_podcast_id,v_user_id) then
    raise exception 'Only current podcast team members may view activity.' using errcode='42501';
  end if;
  if (p_before_created_at is null) <> (p_before_activity_id is null) then
    raise exception 'Both activity cursor fields must be supplied together.' using errcode='22023';
  end if;
  with activity as (
    select 'event:'||ev.id::text as activity_id,
      ev.created_at,'task_'||ev.event_type as activity_type,
      ev.actor_user_id,t.id as task_id,t.title as task_title,
      case ev.event_type
        when 'created' then 'Task created'
        when 'status_changed' then 'Task status changed to '||coalesce(ev.details->>'to_status','updated')
        when 'reassigned' then 'Task reassigned'
        else 'Task details updated'
      end as message
    from private.cr_episode_production_task_events ev
    join private.cr_episode_production_tasks t on t.id=ev.task_id
    join public.podcast_episodes e on e.id=t.episode_id
    where e.podcast_id=p_podcast_id
    union all
    select 'comment:'||c.id::text as activity_id,
      c.created_at,'task_comment' as activity_type,
      c.author_user_id,t.id,t.title,c.body as message
    from private.cr_episode_production_task_comments c
    join private.cr_episode_production_tasks t on t.id=c.task_id
    join public.podcast_episodes e on e.id=t.episode_id
    where e.podcast_id=p_podcast_id
  ), page as (
    select * from activity a
    where p_before_created_at is null
      or (a.created_at,a.activity_id)<(p_before_created_at,p_before_activity_id)
    order by a.created_at desc,a.activity_id desc
    limit greatest(1,least(coalesce(p_limit,25),50))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'activity_id',p.activity_id,'created_at',p.created_at,
    'activity_type',p.activity_type,'actor_user_id',p.actor_user_id,
    'task_id',p.task_id,'task_title',p.task_title,'message',p.message
  ) order by p.created_at desc,p.activity_id desc),'[]'::jsonb)
  into v_result from page p;
  return v_result;
end;
$function$;

create or replace function public.cr_get_my_episode_production_notification_preferences()
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select jsonb_build_object(
    'task_assigned',coalesce(p.task_assigned,true),
    'task_reassigned',coalesce(p.task_reassigned,true),
    'status_changed',coalesce(p.status_changed,true),
    'comment_mentioned',coalesce(p.comment_mentioned,true)
  ) into v_result
  from (select 1) seed
  left join private.cr_episode_production_notification_preferences p on p.user_id=v_user_id;
  return v_result;
end;
$function$;

create or replace function public.cr_update_my_episode_production_notification_preferences(
  p_task_assigned boolean,
  p_task_reassigned boolean,
  p_status_changed boolean,
  p_comment_mentioned boolean
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_task_assigned is null or p_task_reassigned is null
     or p_status_changed is null or p_comment_mentioned is null then
    raise exception 'All notification preferences must be explicit.' using errcode='22023';
  end if;
  insert into private.cr_episode_production_notification_preferences(
    user_id,task_assigned,task_reassigned,status_changed,comment_mentioned,updated_at
  ) values(v_user_id,p_task_assigned,p_task_reassigned,p_status_changed,p_comment_mentioned,now())
  on conflict(user_id) do update set
    task_assigned=excluded.task_assigned,
    task_reassigned=excluded.task_reassigned,
    status_changed=excluded.status_changed,
    comment_mentioned=excluded.comment_mentioned,
    updated_at=now();
  select jsonb_build_object(
    'task_assigned',task_assigned,'task_reassigned',task_reassigned,
    'status_changed',status_changed,'comment_mentioned',comment_mentioned
  ) into v_result from private.cr_episode_production_notification_preferences
  where user_id=v_user_id;
  return v_result;
end;
$function$;

-- Preserve the existing task event behavior while honoring the recipient's preferences.
create or replace function private.cr_notify_episode_production_task_event()
returns trigger language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_task private.cr_episode_production_tasks%rowtype;
  v_recipient uuid;
  v_message text;
  v_enabled boolean:=true;
  v_type text;
begin
  select * into v_task from private.cr_episode_production_tasks where id=new.task_id;
  if not found then return new; end if;
  if new.event_type='created' then
    v_recipient:=v_task.assigned_to; v_type:='task_assigned';
    v_message:='You were assigned: '||v_task.title;
  elsif new.event_type='reassigned' then
    v_recipient:=v_task.assigned_to; v_type:='task_reassigned';
    v_message:='A production task was assigned to you: '||v_task.title;
  elsif new.event_type='status_changed' then
    v_recipient:=v_task.created_by; v_type:='status_changed';
    v_message:='Task status changed: '||v_task.title||' ('||v_task.status||')';
  else
    return new;
  end if;
  if v_recipient is not null and v_recipient is distinct from new.actor_user_id then
    select case v_type
      when 'task_assigned' then coalesce(p.task_assigned,true)
      when 'task_reassigned' then coalesce(p.task_reassigned,true)
      when 'status_changed' then coalesce(p.status_changed,true)
      else true end
    into v_enabled
    from (select 1) seed
    left join private.cr_episode_production_notification_preferences p
      on p.user_id=v_recipient;
    if coalesce(v_enabled,true) then
      insert into private.cr_episode_production_notifications(recipient_user_id,task_id,event_type,message)
      values(v_recipient,v_task.id,v_type,left(v_message,240));
    end if;
  end if;
  return new;
end;
$function$;

-- Separate signature preserves the original two-argument comment RPC for older clients.
create or replace function public.cr_add_episode_production_task_comment_with_mentions(
  p_task_id uuid,p_body text,p_mentioned_user_ids uuid[] default '{}'::uuid[]
)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_user_id uuid:=auth.uid();
  v_podcast_id uuid;
  v_comment private.cr_episode_production_task_comments%rowtype;
  v_target uuid;
  v_enabled boolean;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'Comment must contain 1–2000 characters.' using errcode='22023';
  end if;
  if coalesce(cardinality(p_mentioned_user_ids),0)>20 then
    raise exception 'A comment may mention at most 20 team members.' using errcode='22023';
  end if;
  select e.podcast_id into v_podcast_id
  from private.cr_episode_production_tasks t
  join public.podcast_episodes e on e.id=t.episode_id
  where t.id=p_task_id;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  if not private.cr_is_podcast_team_member(v_podcast_id,v_user_id) then
    raise exception 'Only current podcast team members may comment on this task.' using errcode='42501';
  end if;
  if (select count(*) from private.cr_episode_production_task_comments where task_id=p_task_id)>=200 then
    raise exception 'This task has reached its discussion limit.' using errcode='22023';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_mentioned_user_ids,'{}'::uuid[])) target(user_id)
    where target.user_id is null
       or (target.user_id<>v_user_id and not private.cr_is_podcast_team_member(v_podcast_id,target.user_id))
  ) then
    raise exception 'Every mentioned member must belong to this podcast team.' using errcode='42501';
  end if;
  insert into private.cr_episode_production_task_comments(task_id,author_user_id,body)
  values(p_task_id,v_user_id,btrim(p_body)) returning * into v_comment;
  for v_target in
    select distinct target.user_id
    from unnest(coalesce(p_mentioned_user_ids,'{}'::uuid[])) target(user_id)
    where target.user_id is not null and target.user_id<>v_user_id
  loop
    insert into private.cr_episode_production_task_comment_mentions(comment_id,mentioned_user_id)
    values(v_comment.id,v_target) on conflict do nothing;
    select coalesce(p.comment_mentioned,true) into v_enabled
    from (select 1) seed
    left join private.cr_episode_production_notification_preferences p on p.user_id=v_target;
    if coalesce(v_enabled,true) then
      insert into private.cr_episode_production_notifications(
        recipient_user_id,task_id,event_type,message
      ) values(v_target,p_task_id,'comment_mentioned',
        left('You were mentioned in a team discussion: '||
          (select title from private.cr_episode_production_tasks where id=p_task_id),240));
    end if;
  end loop;
  return jsonb_build_object('comment_id',v_comment.id,'created_at',v_comment.created_at,
    'mentioned_user_ids',coalesce((select jsonb_agg(m.mentioned_user_id)
      from private.cr_episode_production_task_comment_mentions m where m.comment_id=v_comment.id),'[]'::jsonb));
end;
$function$;

create or replace function public.cr_list_episode_production_task_comments_with_mentions(p_task_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_user_id uuid:=auth.uid(); v_podcast_id uuid; v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
  select e.podcast_id into v_podcast_id
  from private.cr_episode_production_tasks t
  join public.podcast_episodes e on e.id=t.episode_id
  where t.id=p_task_id;
  if not found then raise exception 'Production task not found.' using errcode='P0002'; end if;
  if not private.cr_is_podcast_team_member(v_podcast_id,v_user_id) then
    raise exception 'Only current podcast team members may view task discussions.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'comment_id',c.id,'author_user_id',c.author_user_id,'body',c.body,
    'created_at',c.created_at,
    'mentioned_user_ids',coalesce((select jsonb_agg(m.mentioned_user_id order by m.mentioned_user_id)
      from private.cr_episode_production_task_comment_mentions m where m.comment_id=c.id),'[]'::jsonb)
  ) order by c.created_at asc,c.id asc),'[]'::jsonb)
  into v_result from (
    select * from private.cr_episode_production_task_comments
    where task_id=p_task_id order by created_at desc,id desc limit 50
  ) c;
  return v_result;
end;
$function$;

alter table private.cr_episode_production_task_comment_mentions owner to postgres;
alter table private.cr_episode_production_notification_preferences owner to postgres;
alter function public.cr_list_episode_production_task_members(uuid) owner to postgres;
alter function public.cr_list_episode_production_activity(uuid,timestamptz,text,integer) owner to postgres;
alter function public.cr_get_my_episode_production_notification_preferences() owner to postgres;
alter function public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean) owner to postgres;
alter function private.cr_notify_episode_production_task_event() owner to postgres;
alter function public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[]) owner to postgres;
alter function public.cr_list_episode_production_task_comments_with_mentions(uuid) owner to postgres;

revoke all on function public.cr_list_episode_production_task_members(uuid) from public,anon,authenticated;
revoke all on function public.cr_list_episode_production_activity(uuid,timestamptz,text,integer) from public,anon,authenticated;
revoke all on function public.cr_get_my_episode_production_notification_preferences() from public,anon,authenticated;
revoke all on function public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean) from public,anon,authenticated;
revoke all on function public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[]) from public,anon,authenticated;
revoke all on function public.cr_list_episode_production_task_comments_with_mentions(uuid) from public,anon,authenticated;
revoke all on function private.cr_notify_episode_production_task_event() from public,anon,authenticated;
grant execute on function public.cr_list_episode_production_task_members(uuid) to authenticated;
grant execute on function public.cr_list_episode_production_activity(uuid,timestamptz,text,integer) to authenticated;
grant execute on function public.cr_get_my_episode_production_notification_preferences() to authenticated;
grant execute on function public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean) to authenticated;
grant execute on function public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[]) to authenticated;
grant execute on function public.cr_list_episode_production_task_comments_with_mentions(uuid) to authenticated;

commit;
