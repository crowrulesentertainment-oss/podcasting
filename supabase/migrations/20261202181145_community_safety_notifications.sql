-- Phase 5.16: community report status and appeal events use the existing in-app notification inbox.
create or replace function private.notify_community_report_status()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_reporter uuid;
  v_enabled boolean;
  v_label text;
  v_message text;
  v_target text := '/podcasting/safety.html';
  v_is_public boolean;
begin
  if tg_table_name <> 'community_reports' then
    if new.status is not distinct from old.status then return new; end if;
    if tg_table_name = 'podcast_member_reports' then
      v_reporter := new.reporter_user_id; v_label := 'member';
    elsif tg_table_name = 'podcast_direct_reports' then
      v_reporter := new.reporter_id; v_label := 'private-message';
    else return new;
    end if;
    if v_reporter is null then return new; end if;
    select coalesce(p.moderation_enabled,true) into v_enabled
      from (select 1) s left join public.podcast_notification_preferences p on p.user_id=v_reporter;
    if coalesce(v_enabled,true) then
      insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
      values(v_reporter,null,'moderation_update',
        'Your '||v_label||' report status was updated to: '||replace(coalesce(new.status,'updated'),'_',' ')||'.',v_target);
    end if;
    return new;
  end if;

  v_reporter := new.reporter_id;
  if new.appeal_requested_at is not null
     and new.appeal_requested_at is distinct from old.appeal_requested_at then
    select coalesce(p.moderation_enabled,true) into v_enabled
      from (select 1) s left join public.podcast_notification_preferences p on p.user_id=v_reporter;
    if v_reporter is not null and coalesce(v_enabled,true) then
      insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
      values(v_reporter,null,'moderation_update',
        'Your appeal was received and returned to the moderation review queue.',v_target);
    end if;

    insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
    select admins.user_id,null,'moderation_update',
      'A member submitted an appeal for a community report. Open the moderation dashboard to review it.',
      '/podcasting/moderation.html'
    from (
      select distinct admin_ids.user_id
      from (
        select m.user_id from public.members m
          where lower(coalesce(m.status,''))='active' and lower(coalesce(m.role,'')) in ('admin','owner','super_admin')
        union
        select h.user_id from public.hub_admins h
          where lower(coalesce(h.role,'')) in ('admin','owner','super_admin')
        union
        select a.user_id from public.cr_admins a
          where a.is_active=true and lower(coalesce(a.role,'')) in ('admin','owner','super_admin')
        union
        select u.id from auth.users u
          where lower(coalesce(u.raw_app_meta_data->>'role','')) in ('admin','owner','super_admin')
      ) admin_ids where admin_ids.user_id is not null
    ) admins
    left join public.podcast_notification_preferences pref on pref.user_id=admins.user_id
    where coalesce(pref.moderation_enabled,true);
    return new;
  end if;

  if new.status is not distinct from old.status
     and new.resolution_summary is not distinct from old.resolution_summary then return new; end if;

  if new.target_type in ('post','comment') then
    select a.is_public into v_is_public from public.cr_podcast_activity_v5 a where a.id=new.target_id;
  end if;
  v_message := case
    when new.status='reviewing' then 'Your community report is now being reviewed.'
    when new.status='resolved' and v_is_public is false then 'Your community report was reviewed. The reported content was removed from public view.'
    when new.status='resolved' and v_is_public is true then 'Your community report was reviewed. The reported content remains or has been restored to public view.'
    when new.status='dismissed' then 'Your community report was reviewed and closed without a content removal.'
    else 'Your community report status was updated to: '||replace(coalesce(new.status,'updated'),'_',' ')||'.'
  end;
  if nullif(btrim(coalesce(new.resolution_summary,'')),'') is not null then
    v_message := v_message||' Moderator update: '||btrim(new.resolution_summary);
  end if;
  select coalesce(p.moderation_enabled,true) into v_enabled
    from (select 1) s left join public.podcast_notification_preferences p on p.user_id=v_reporter;
  if v_reporter is not null and coalesce(v_enabled,true) then
    insert into public.community_notifications(user_id,actor_id,kind,message,target_url)
    values(v_reporter,null,'moderation_update',v_message,v_target);
  end if;
  return new;
end;
$function$;