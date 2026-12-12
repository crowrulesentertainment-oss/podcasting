create or replace function private.crowtinuos_scene_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_event text;
  v_summary text;
  v_details jsonb;
begin
  if tg_op = 'INSERT' then
    v_event := case when new.assigned_to is not null then 'scene_task_assigned' else 'scene_task_created' end;
    v_summary := case when new.assigned_to is not null
      then 'A production task was assigned: ' || new.title
      else 'A production task was created: ' || new.title end;
    v_details := jsonb_build_object('task_id',new.id,'title',new.title,'assigned_to',new.assigned_to,'due_at',new.due_at);
  elsif tg_op = 'UPDATE' then
    if new.assigned_to is distinct from old.assigned_to then
      v_event := 'scene_task_assigned';
      v_summary := case when new.assigned_to is null
        then 'A production task was unassigned: ' || new.title
        else 'A production task was assigned: ' || new.title end;
    elsif new.status is distinct from old.status then
      v_event := 'scene_task_status';
      v_summary := 'Production task status changed: ' || new.title || ' (' || replace(new.status,'_',' ') || ')';
    elsif new.due_at is distinct from old.due_at then
      v_event := 'scene_task_deadline';
      v_summary := 'Production task deadline changed: ' || new.title;
    else
      return new;
    end if;
    v_details := jsonb_build_object('task_id',new.id,'title',new.title,'assigned_to',new.assigned_to,'previous_assignee',old.assigned_to,'status',new.status,'due_at',new.due_at);
  else
    return new;
  end if;

  insert into public.neverending_activity(project_id,actor_id,event_type,details,summary,entity_id)
  values(new.project_id,v_actor,v_event,v_details,v_summary,new.id);
  return new;
end;
$$;

drop trigger if exists crowtinuos_scene_task_activity on public.crowtinuos_scenes;
create trigger crowtinuos_scene_task_activity
after insert or update of assigned_to,status,due_at,title on public.crowtinuos_scenes
for each row execute function private.crowtinuos_scene_task_activity();

create or replace function private.neverending_fanout_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_creator uuid;
begin
 if new.actor_id is null then return new; end if;
 if new.event_type in ('creator_mentioned','team_invited','team_role_changed','team_member_removed') then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select new.entity_id,new.project_id,new.id where new.entity_id is not null and new.entity_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
 elsif new.event_type in ('contribution_submitted','team_joined') then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select r.user_id,new.project_id,new.id from (
   select p.owner_id user_id from public.neverending_projects p where p.id=new.project_id
   union select m.user_id from public.neverending_members m where m.project_id=new.project_id and m.invitation_status='accepted' and m.role in ('editor','story_director')
  ) r where r.user_id is not null and r.user_id<>new.actor_id on conflict(user_id,activity_id) do nothing;
 elsif new.event_type in ('contribution_published','review_requested','contribution_rejected') then
  select s.creator_id into v_creator from public.neverending_segments s where s.id=new.entity_id;
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select v_creator,new.project_id,new.id where v_creator is not null and v_creator<>new.actor_id on conflict(user_id,activity_id) do nothing;
 elsif new.event_type='team_note_posted' then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select m.user_id,new.project_id,new.id from public.neverending_members m where m.project_id=new.project_id and m.invitation_status='accepted' and m.user_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select p.owner_id,new.project_id,new.id from public.neverending_projects p where p.id=new.project_id and p.owner_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
 elsif new.event_type in ('scene_task_created','scene_task_assigned','scene_task_status','scene_task_deadline') then
  insert into public.neverending_notifications(user_id,project_id,activity_id)
  select distinct recipient.user_id,new.project_id,new.id
  from (
    select (new.details->>'assigned_to')::uuid as user_id
    union
    select p.owner_id from public.neverending_projects p where p.id=new.project_id
    union
    select m.user_id from public.neverending_members m
    where m.project_id=new.project_id and m.invitation_status='accepted'
      and m.role in ('editor','story_director')
      and new.event_type in ('scene_task_created','scene_task_assigned')
  ) recipient
  where recipient.user_id is not null and recipient.user_id<>new.actor_id
  on conflict(user_id,activity_id) do nothing;
 end if;
 return new;
end;
$function$;
