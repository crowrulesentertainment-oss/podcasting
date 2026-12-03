-- Phase 5.62.1: Tighten studio channel visibility and alert targeting
drop policy if exists cr_network_messages_read on public.podcast_documentary_festival_network_messages;
create policy cr_network_messages_read on public.podcast_documentary_festival_network_messages
for select to authenticated using (
  (
    exists (select 1 from public.podcast_documentary_festivals f
      where f.id = podcast_documentary_festival_network_messages.festival_id and f.created_by = (select auth.uid()))
    or exists (select 1 from public.podcast_documentary_festival_staff s
      where s.festival_id = podcast_documentary_festival_network_messages.festival_id and s.user_id = (select auth.uid()))
  )
  and (
    studio_id is null
    or exists (select 1 from public.podcast_documentary_festival_network_assignments a
      where a.festival_id = podcast_documentary_festival_network_messages.festival_id
        and a.studio_id = podcast_documentary_festival_network_messages.studio_id
        and a.user_id = (select auth.uid()))
    or exists (select 1 from public.podcast_documentary_festivals f
      where f.id = podcast_documentary_festival_network_messages.festival_id and f.created_by = (select auth.uid()))
    or exists (select 1 from public.podcast_documentary_festival_staff s
      where s.festival_id = podcast_documentary_festival_network_messages.festival_id
        and s.user_id = (select auth.uid())
        and s.role in ('director','technical_director','producer','stage_manager'))
  )
);

create or replace function private.cr_notify_incident_crew()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.podcast_documentary_festival_network_notifications
    (festival_id, recipient_id, incident_id, notification_type, title, body, priority)
  select new.festival_id, recipients.user_id, new.id, 'incident', new.title,
    coalesce(new.details, ''),
    case when new.severity = 'critical' then 'critical' when new.severity = 'warning' then 'high' else 'normal' end
  from (
    select s.user_id from public.podcast_documentary_festival_staff s
      where s.festival_id = new.festival_id
        and s.role in ('director','technical_director','producer','stage_manager')
    union
    select a.user_id from public.podcast_documentary_festival_network_assignments a
      where a.festival_id = new.festival_id
        and (new.studio_id is null or a.studio_id = new.studio_id)
    union
    select f.created_by from public.podcast_documentary_festivals f where f.id = new.festival_id
  ) recipients
  where recipients.user_id is not null
  on conflict (incident_id, recipient_id) do nothing;
  return new;
end;
$$;
revoke all on function private.cr_notify_incident_crew() from public, anon, authenticated;
