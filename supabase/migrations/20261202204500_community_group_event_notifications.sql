create or replace function private.notify_group_community_event_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_circle_name text;
  v_event_title text;
  v_host uuid;
  v_member record;
begin
  if tg_table_name = 'community_events' then
    if new.circle_id is null or new.status <> 'published' or new.is_published is not true then return new; end if;
    select c.name into v_circle_name from public.podcast_community_circles c where c.id = new.circle_id;
    for v_member in
      select m.member_id from public.podcast_community_circle_members m
      where m.circle_id = new.circle_id and m.member_id <> new.host_id
    loop
      if coalesce((select p.membership_enabled from public.podcast_notification_preferences p where p.user_id = v_member.member_id), true) then
        insert into public.community_notifications(user_id, actor_id, kind, message, target_url)
        values (v_member.member_id, new.host_id, 'group_event_created',
          'New event in ' || coalesce(v_circle_name, 'your group') || ': ' || new.title,
          '/podcasting/community.html#event-' || new.id::text);
      end if;
    end loop;
    return new;
  elsif tg_table_name = 'community_event_rsvps' then
    if new.response is not distinct from old.response then return new; end if;
    select e.host_id, e.title into v_host, v_event_title from public.community_events e where e.id = new.event_id;
    if v_host is not null and v_host <> new.user_id
      and coalesce((select p.membership_enabled from public.podcast_notification_preferences p where p.user_id = v_host), true) then
      insert into public.community_notifications(user_id, actor_id, kind, message, target_url)
      values (v_host, new.user_id, 'event_rsvp_updated',
        'A member updated their RSVP for your event: ' || v_event_title,
        '/podcasting/community.html#event-' || new.event_id::text);
    end if;
    return new;
  end if;
  return new;
end;
$function$;
revoke all on function private.notify_group_community_event_activity() from public, anon, authenticated;
drop trigger if exists community_group_event_created_notification on public.community_events;
create trigger community_group_event_created_notification after insert on public.community_events
for each row execute function private.notify_group_community_event_activity();
drop trigger if exists community_group_event_rsvp_updated_notification on public.community_event_rsvps;
create trigger community_group_event_rsvp_updated_notification after update of response on public.community_event_rsvps
for each row execute function private.notify_group_community_event_activity();