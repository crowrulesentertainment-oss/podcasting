-- Phase 5.62: Unified production communications and crew alerts
create table if not exists public.podcast_documentary_festival_network_messages (
  id uuid primary key default gen_random_uuid(),
  festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
  studio_id uuid null references public.podcast_documentary_festival_studios(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  message_type text not null default 'message' check (message_type in ('message','announcement','incident_update')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint cr_network_message_studio_scope check (studio_id is null or festival_id is not null)
);
create index if not exists cr_network_messages_festival_created_idx on public.podcast_documentary_festival_network_messages(festival_id, created_at desc);
create index if not exists cr_network_messages_studio_created_idx on public.podcast_documentary_festival_network_messages(studio_id, created_at desc);

create table if not exists public.podcast_documentary_festival_network_notifications (
  id uuid primary key default gen_random_uuid(),
  festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  incident_id uuid null references public.podcast_documentary_festival_network_incidents(id) on delete cascade,
  notification_type text not null default 'incident' check (notification_type in ('incident','announcement','crew_response')),
  title text not null,
  body text not null default '',
  priority text not null default 'normal' check (priority in ('normal','high','critical')),
  read_at timestamptz,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  unique (incident_id, recipient_id)
);
create index if not exists cr_network_notifications_inbox_idx on public.podcast_documentary_festival_network_notifications(recipient_id, created_at desc);

alter table public.podcast_documentary_festival_network_messages enable row level security;
alter table public.podcast_documentary_festival_network_notifications enable row level security;
revoke all on public.podcast_documentary_festival_network_messages from anon;
revoke all on public.podcast_documentary_festival_network_notifications from anon;
grant select, insert on public.podcast_documentary_festival_network_messages to authenticated;
grant select, update on public.podcast_documentary_festival_network_notifications to authenticated;

drop policy if exists cr_network_messages_read on public.podcast_documentary_festival_network_messages;
create policy cr_network_messages_read on public.podcast_documentary_festival_network_messages
for select to authenticated using (
  exists (select 1 from public.podcast_documentary_festivals f where f.id = podcast_documentary_festival_network_messages.festival_id and f.created_by = (select auth.uid()))
  or exists (select 1 from public.podcast_documentary_festival_staff s where s.festival_id = podcast_documentary_festival_network_messages.festival_id and s.user_id = (select auth.uid()))
);
drop policy if exists cr_network_messages_send on public.podcast_documentary_festival_network_messages;
create policy cr_network_messages_send on public.podcast_documentary_festival_network_messages
for insert to authenticated with check (
  sender_id = (select auth.uid())
  and exists (
    select 1 from public.podcast_documentary_festivals f
    where f.id = festival_id and (
      f.created_by = (select auth.uid())
      or exists (select 1 from public.podcast_documentary_festival_staff s where s.festival_id = f.id and s.user_id = (select auth.uid()))
    )
  )
  and (
    (message_type = 'message' and (
      studio_id is null or exists (
        select 1 from public.podcast_documentary_festival_network_assignments a
        where a.festival_id = podcast_documentary_festival_network_messages.festival_id and a.studio_id = podcast_documentary_festival_network_messages.studio_id and a.user_id = (select auth.uid())
      ) or exists (
        select 1 from public.podcast_documentary_festivals f
        where f.id = festival_id and f.created_by = (select auth.uid())
      ) or exists (
        select 1 from public.podcast_documentary_festival_staff s
        where s.festival_id = podcast_documentary_festival_network_messages.festival_id and s.user_id = (select auth.uid())
          and s.role in ('director','technical_director','producer','stage_manager')
      )
    ))
    or (message_type in ('announcement','incident_update') and (
      exists (select 1 from public.podcast_documentary_festivals f where f.id = festival_id and f.created_by = (select auth.uid()))
      or exists (select 1 from public.podcast_documentary_festival_staff s where s.festival_id = podcast_documentary_festival_network_messages.festival_id and s.user_id = (select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
    ))
  )
);

drop policy if exists cr_network_notifications_read on public.podcast_documentary_festival_network_notifications;
create policy cr_network_notifications_read on public.podcast_documentary_festival_network_notifications
for select to authenticated using (recipient_id = (select auth.uid()));
drop policy if exists cr_network_notifications_update on public.podcast_documentary_festival_network_notifications;
create policy cr_network_notifications_update on public.podcast_documentary_festival_network_notifications
for update to authenticated using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

create schema if not exists private;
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
drop trigger if exists cr_network_incident_notify_crew on public.podcast_documentary_festival_network_incidents;
create trigger cr_network_incident_notify_crew
after insert on public.podcast_documentary_festival_network_incidents
for each row execute function private.cr_notify_incident_crew();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='podcast_documentary_festival_network_messages') then
      alter publication supabase_realtime add table public.podcast_documentary_festival_network_messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='podcast_documentary_festival_network_notifications') then
      alter publication supabase_realtime add table public.podcast_documentary_festival_network_notifications;
    end if;
  end if;
end $$;
