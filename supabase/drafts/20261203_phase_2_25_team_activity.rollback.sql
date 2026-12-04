-- Phase 2.25 draft-only rollback. Run before the base episode-draft rollback.
begin;
revoke all on function public.cr_list_episode_production_task_members(uuid) from public,anon,authenticated;
revoke all on function public.cr_list_episode_production_activity(uuid,timestamptz,text,integer) from public,anon,authenticated;
revoke all on function public.cr_get_my_episode_production_notification_preferences() from public,anon,authenticated;
revoke all on function public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean) from public,anon,authenticated;
revoke all on function public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[]) from public,anon,authenticated;
revoke all on function public.cr_list_episode_production_task_comments_with_mentions(uuid) from public,anon,authenticated;
drop function if exists public.cr_list_episode_production_task_members(uuid);
drop function if exists public.cr_list_episode_production_activity(uuid,timestamptz,text,integer);
drop function if exists public.cr_get_my_episode_production_notification_preferences();
drop function if exists public.cr_update_my_episode_production_notification_preferences(boolean,boolean,boolean,boolean);
drop function if exists public.cr_add_episode_production_task_comment_with_mentions(uuid,text,uuid[]);
drop function if exists public.cr_list_episode_production_task_comments_with_mentions(uuid);

-- Restore Phase 2.24 notification behavior exactly.
create or replace function private.cr_notify_episode_production_task_event()
returns trigger language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_task private.cr_episode_production_tasks%rowtype; v_recipient uuid; v_message text;
begin
  select * into v_task from private.cr_episode_production_tasks where id=new.task_id;
  if not found then return new; end if;
  if new.event_type='created' then
    v_recipient:=v_task.assigned_to; v_message:='You were assigned: '||v_task.title;
  elsif new.event_type='reassigned' then
    v_recipient:=v_task.assigned_to; v_message:='A production task was assigned to you: '||v_task.title;
  elsif new.event_type='status_changed' then
    v_recipient:=v_task.created_by; v_message:='Task status changed: '||v_task.title||' ('||v_task.status||')';
  else return new;
  end if;
  if v_recipient is not null and v_recipient is distinct from new.actor_user_id then
    insert into private.cr_episode_production_notifications(recipient_user_id,task_id,event_type,message)
    values(v_recipient,v_task.id,
      case new.event_type when 'created' then 'task_assigned'
        when 'reassigned' then 'task_reassigned' else 'status_changed' end,
      left(v_message,240));
  end if;
  return new;
end;
$function$;
alter function private.cr_notify_episode_production_task_event() owner to postgres;
revoke all on function private.cr_notify_episode_production_task_event() from public,anon,authenticated;

alter table private.cr_episode_production_notifications
  drop constraint if exists cr_episode_production_notifications_event_type_check;
alter table private.cr_episode_production_notifications
  add constraint cr_episode_production_notifications_event_type_check
  check (event_type in ('task_assigned','task_reassigned','status_changed'));

drop table if exists private.cr_episode_production_notification_preferences;
drop table if exists private.cr_episode_production_task_comment_mentions;
commit;
