-- Phase 5.63: crew availability, shift scheduling and response automation
create table if not exists public.podcast_documentary_festival_crew_availability (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 availability_status text not null default 'available' check (availability_status in ('available','tentative','unavailable','on_call')),
 available_from timestamptz not null,
 available_until timestamptz not null,
 note text not null default '' check (char_length(note) <= 1000),
 updated_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 check (available_until > available_from)
);
create index if not exists cr_festival_crew_availability_lookup on public.podcast_documentary_festival_crew_availability(festival_id,user_id,available_from,available_until);

create table if not exists public.podcast_documentary_festival_crew_shifts (
 id uuid primary key default gen_random_uuid(),
 festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 studio_id uuid not null references public.podcast_documentary_festival_studios(id) on delete cascade,
 schedule_id uuid null references public.podcast_documentary_festival_network_schedule(id) on delete set null,
 assignment_id uuid not null references public.podcast_documentary_festival_network_assignments(id) on delete restrict,
 assigned_to uuid not null references auth.users(id) on delete cascade,
 role text not null,
 shift_start timestamptz not null,
 shift_end timestamptz not null,
 response_due_at timestamptz not null,
 status text not null default 'invited' check (status in ('invited','confirmed','declined','completed','cancelled')),
 responded_at timestamptz,
 response_note text not null default '' check (char_length(response_note) <= 1000),
 notes text not null default '' check (char_length(notes) <= 2000),
 reminder_sent_at timestamptz,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (shift_end > shift_start),
 check (response_due_at <= shift_start)
);
create index if not exists cr_festival_shifts_calendar on public.podcast_documentary_festival_crew_shifts(festival_id,shift_start,shift_end);
create index if not exists cr_festival_shifts_assignee on public.podcast_documentary_festival_crew_shifts(assigned_to,status,shift_start);

alter table public.podcast_documentary_festival_network_notifications
 drop constraint if exists podcast_documentary_festival_network_no_notification_type_check;
alter table public.podcast_documentary_festival_network_notifications
 add constraint cr_network_notification_type_check
 check (notification_type in ('incident','announcement','crew_response','shift_invitation','shift_reminder'));
alter table public.podcast_documentary_festival_network_notifications
 add column if not exists shift_id uuid references public.podcast_documentary_festival_crew_shifts(id) on delete cascade;
create unique index if not exists cr_network_notification_shift_once
 on public.podcast_documentary_festival_network_notifications(shift_id,recipient_id,notification_type)
 where shift_id is not null;

alter table public.podcast_documentary_festival_crew_availability enable row level security;
alter table public.podcast_documentary_festival_crew_shifts enable row level security;
revoke all on public.podcast_documentary_festival_crew_availability from anon,authenticated;
revoke all on public.podcast_documentary_festival_crew_shifts from anon,authenticated;
grant select,insert,update,delete on public.podcast_documentary_festival_crew_availability to authenticated;
grant select,insert,delete on public.podcast_documentary_festival_crew_shifts to authenticated;
grant update (status,responded_at,response_note,updated_at) on public.podcast_documentary_festival_crew_shifts to authenticated;

drop policy if exists cr_crew_availability_read on public.podcast_documentary_festival_crew_availability;
create policy cr_crew_availability_read on public.podcast_documentary_festival_crew_availability for select to authenticated using (
 user_id=(select auth.uid())
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_availability.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_availability.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
);
drop policy if exists cr_crew_availability_insert on public.podcast_documentary_festival_crew_availability;
create policy cr_crew_availability_insert on public.podcast_documentary_festival_crew_availability for insert to authenticated with check (
 user_id=(select auth.uid()) and (
 exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_availability.festival_id and s.user_id=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_network_assignments a where a.festival_id=podcast_documentary_festival_crew_availability.festival_id and a.user_id=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_availability.festival_id and f.created_by=(select auth.uid()))
 )
);
drop policy if exists cr_crew_availability_update on public.podcast_documentary_festival_crew_availability;
create policy cr_crew_availability_update on public.podcast_documentary_festival_crew_availability for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
drop policy if exists cr_crew_availability_delete on public.podcast_documentary_festival_crew_availability;
create policy cr_crew_availability_delete on public.podcast_documentary_festival_crew_availability for delete to authenticated using (user_id=(select auth.uid()));

drop policy if exists cr_crew_shifts_read on public.podcast_documentary_festival_crew_shifts;
create policy cr_crew_shifts_read on public.podcast_documentary_festival_crew_shifts for select to authenticated using (
 assigned_to=(select auth.uid())
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()))
);
drop policy if exists cr_crew_shifts_insert on public.podcast_documentary_festival_crew_shifts;
create policy cr_crew_shifts_insert on public.podcast_documentary_festival_crew_shifts for insert to authenticated with check (
 created_by=(select auth.uid()) and (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
 ) and (schedule_id is null or exists(select 1 from public.podcast_documentary_festival_network_schedule ns where ns.id=podcast_documentary_festival_crew_shifts.schedule_id and ns.festival_id=podcast_documentary_festival_crew_shifts.festival_id and ns.studio_id=podcast_documentary_festival_crew_shifts.studio_id))
 and exists(
 select 1 from public.podcast_documentary_festival_network_assignments a
 where a.id=podcast_documentary_festival_crew_shifts.assignment_id and a.festival_id=podcast_documentary_festival_crew_shifts.festival_id and a.studio_id=podcast_documentary_festival_crew_shifts.studio_id and a.user_id=podcast_documentary_festival_crew_shifts.assigned_to
 )
);
drop policy if exists cr_crew_shifts_update on public.podcast_documentary_festival_crew_shifts;
create policy cr_crew_shifts_update on public.podcast_documentary_festival_crew_shifts for update to authenticated using (
 assigned_to=(select auth.uid())
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
) with check (
 assigned_to=(select auth.uid())
 or exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
);
drop policy if exists cr_crew_shifts_delete on public.podcast_documentary_festival_crew_shifts;
create policy cr_crew_shifts_delete on public.podcast_documentary_festival_crew_shifts for delete to authenticated using (
 exists(select 1 from public.podcast_documentary_festivals f where f.id=podcast_documentary_festival_crew_shifts.festival_id and f.created_by=(select auth.uid()))
 or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=podcast_documentary_festival_crew_shifts.festival_id and s.user_id=(select auth.uid()) and s.role in ('director','technical_director','producer','stage_manager'))
);

create or replace function private.cr_notify_crew_shift_invitation()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
 insert into public.podcast_documentary_festival_network_notifications
 (festival_id,recipient_id,shift_id,notification_type,title,body,priority)
 values (new.festival_id,new.assigned_to,new.id,'shift_invitation','Crew shift invitation',
 'You have been assigned as '||new.role||' from '||to_char(new.shift_start at time zone 'UTC','YYYY-MM-DD HH24:MI')||' UTC. Please confirm or decline before the response deadline.',
 'normal')
 on conflict (shift_id,recipient_id,notification_type) where shift_id is not null do nothing;
 return new;
end;
$$;
revoke all on function private.cr_notify_crew_shift_invitation() from public,anon,authenticated;
drop trigger if exists cr_crew_shift_invitation on public.podcast_documentary_festival_crew_shifts;
create trigger cr_crew_shift_invitation after insert on public.podcast_documentary_festival_crew_shifts
for each row execute function private.cr_notify_crew_shift_invitation();

create or replace function private.cr_send_crew_shift_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare affected integer;
begin
 insert into public.podcast_documentary_festival_network_notifications
 (festival_id,recipient_id,shift_id,notification_type,title,body,priority)
 select s.festival_id,s.assigned_to,s.id,'shift_reminder','Crew shift response overdue',
 'Please confirm or decline your assigned '||s.role||' shift. Response deadline: '||to_char(s.response_due_at at time zone 'UTC','YYYY-MM-DD HH24:MI')||' UTC.',
 case when s.shift_start <= now()+interval '2 hours' then 'high' else 'normal' end
 from public.podcast_documentary_festival_crew_shifts s
 where s.status='invited' and s.response_due_at<=now() and s.reminder_sent_at is null
 on conflict (shift_id,recipient_id,notification_type) where shift_id is not null do nothing;
 update public.podcast_documentary_festival_crew_shifts
 set reminder_sent_at=now(),updated_at=now()
 where status='invited' and response_due_at<=now() and reminder_sent_at is null;
 get diagnostics affected = row_count;
 return affected;
end;
$$;
revoke all on function private.cr_send_crew_shift_reminders() from public,anon,authenticated;

create or replace function private.cr_crew_shift_response_updated()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
 if new.status is distinct from old.status and new.status in ('confirmed','declined') then
  insert into public.podcast_documentary_festival_network_notifications
   (festival_id,recipient_id,shift_id,notification_type,title,body,priority)
  select new.festival_id,s.user_id,new.id,'crew_response','Crew shift response received',
   'A crew member has '||new.status||' the '||new.role||' shift.',
   case when new.status='declined' then 'high' else 'normal' end
  from public.podcast_documentary_festival_staff s
  where s.festival_id=new.festival_id and s.role in ('director','technical_director','producer','stage_manager')
  on conflict (shift_id,recipient_id,notification_type) where shift_id is not null do nothing;
 end if;
 return new;
end;
$$;
revoke all on function private.cr_crew_shift_response_updated() from public,anon,authenticated;
drop trigger if exists cr_crew_shift_response_alert on public.podcast_documentary_festival_crew_shifts;
create trigger cr_crew_shift_response_alert after update of status on public.podcast_documentary_festival_crew_shifts
for each row execute function private.cr_crew_shift_response_updated();

do $$
begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  if not exists(select 1 from cron.job where jobname='cr-festival-crew-shift-reminders') then
   perform cron.schedule('cr-festival-crew-shift-reminders','*/5 * * * *','select private.cr_send_crew_shift_reminders();');
  end if;
 end if;
end $$;
