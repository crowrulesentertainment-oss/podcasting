-- Phase 5.57: Distributed Production Network & Multi-Studio Control
create unique index if not exists cr_festival_schedule_id_festival_uidx on public.podcast_documentary_festival_schedule(id,festival_id);
create table if not exists public.podcast_documentary_festival_studios (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 name text not null check(length(trim(name)) between 2 and 100), slug text not null check(slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
 location_label text not null default '', description text not null default '',
 status text not null default 'standby' check(status in ('standby','ready','live','maintenance','offline')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(festival_id,slug), unique(id,festival_id)
);
create table if not exists public.podcast_documentary_festival_network_assignments (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 studio_id uuid not null, user_id uuid not null references auth.users(id) on delete cascade,
 assignment_role text not null check(assignment_role in ('director','technical_director','producer','camera_operator','audio_engineer','host','presenter','floor_manager','editor')),
 availability text not null default 'available' check(availability in ('available','tentative','unavailable','on_call')), notes text not null default '',
 assigned_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade, unique(studio_id,user_id,assignment_role)
);
create table if not exists public.podcast_documentary_festival_network_schedule (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 studio_id uuid not null, schedule_id uuid not null, scheduled_start timestamptz not null, scheduled_end timestamptz,
 program_label text not null default '', status text not null default 'scheduled' check(status in ('scheduled','rehearsal','live','completed','cancelled')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade,
 foreign key(schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 check(scheduled_end is null or scheduled_end>scheduled_start), unique(studio_id,schedule_id)
);
create table if not exists public.podcast_documentary_festival_camera_routes (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 source_studio_id uuid not null, target_studio_id uuid not null, source_schedule_id uuid not null, target_schedule_id uuid not null,
 source_label text not null default 'Remote camera contribution', target_input_label text not null default 'Network contribution',
 status text not null default 'requested' check(status in ('requested','approved','active','paused','completed','rejected')),
 created_by uuid not null references auth.users(id), approved_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(source_studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade,
 foreign key(target_studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade,
 foreign key(source_schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 foreign key(target_schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 check(source_studio_id<>target_studio_id)
);
create table if not exists public.podcast_documentary_festival_program_handoffs (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 from_studio_id uuid not null, to_studio_id uuid not null, from_schedule_id uuid not null, to_schedule_id uuid not null,
 handoff_note text not null default '', status text not null default 'proposed' check(status in ('proposed','ready','initiated','accepted','completed','cancelled')),
 initiated_by uuid references auth.users(id), accepted_by uuid references auth.users(id), created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(from_studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade,
 foreign key(to_studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id) on delete cascade,
 foreign key(from_schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 foreign key(to_schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 check(from_studio_id<>to_studio_id)
);
create table if not exists public.podcast_documentary_festival_network_incidents (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 studio_id uuid, schedule_id uuid, severity text not null default 'warning' check(severity in ('info','warning','critical')),
 category text not null default 'connectivity' check(category in ('connectivity','audio','video','obs','staffing','schedule','archive','other')),
 title text not null check(length(trim(title)) between 3 and 140), details text not null default '',
 status text not null default 'open' check(status in ('open','investigating','resolved','dismissed')),
 reported_by uuid not null references auth.users(id), resolved_by uuid references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id),
 foreign key(schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id)
);
create table if not exists public.podcast_documentary_festival_archive_handoffs (
 id uuid primary key default gen_random_uuid(), festival_id uuid not null references public.podcast_documentary_festivals(id) on delete cascade,
 schedule_id uuid not null, recording_id uuid references public.podcast_documentary_festival_recordings(id) on delete set null, studio_id uuid,
 title text not null, destination_label text not null default 'CrowRules Documentary Archive', storage_bucket text, storage_path text,
 status text not null default 'awaiting_recording' check(status in ('awaiting_recording','ready_for_handoff','handed_off','failed','cancelled')),
 handoff_note text not null default '', created_by uuid not null references auth.users(id), handed_off_by uuid references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(schedule_id,festival_id) references public.podcast_documentary_festival_schedule(id,festival_id) on delete cascade,
 foreign key(studio_id,festival_id) references public.podcast_documentary_festival_studios(id,festival_id)
);
create index if not exists cr_festival_studios_festival_idx on public.podcast_documentary_festival_studios(festival_id,status);
create index if not exists cr_network_assignments_user_idx on public.podcast_documentary_festival_network_assignments(user_id,availability);
create index if not exists cr_network_schedule_time_idx on public.podcast_documentary_festival_network_schedule(festival_id,scheduled_start);
create index if not exists cr_camera_routes_status_idx on public.podcast_documentary_festival_camera_routes(festival_id,status);
create index if not exists cr_program_handoffs_status_idx on public.podcast_documentary_festival_program_handoffs(festival_id,status);
create index if not exists cr_network_incidents_status_idx on public.podcast_documentary_festival_network_incidents(festival_id,status,severity);
create index if not exists cr_archive_handoffs_status_idx on public.podcast_documentary_festival_archive_handoffs(festival_id,status);
do $$ declare t text; begin foreach t in array array['podcast_documentary_festival_studios','podcast_documentary_festival_network_assignments','podcast_documentary_festival_network_schedule','podcast_documentary_festival_camera_routes','podcast_documentary_festival_program_handoffs','podcast_documentary_festival_network_incidents','podcast_documentary_festival_archive_handoffs'] loop
 execute format('alter table public.%I enable row level security',t); execute format('grant select,insert,update,delete on public.%I to authenticated',t); execute format('revoke all on public.%I from anon',t); end loop; end $$;
create policy "cr_network_studios_read" on public.podcast_documentary_festival_studios for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid())));
create policy "cr_network_studios_manage" on public.podcast_documentary_festival_studios for all to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','producer','stage_manager'))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','producer','stage_manager')));
create policy "cr_network_assignments_read" on public.podcast_documentary_festival_network_assignments for select to authenticated using(user_id=(select auth.uid()) or exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid())));
create policy "cr_network_assignments_manage" on public.podcast_documentary_festival_network_assignments for all to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','producer','stage_manager'))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','producer','stage_manager')));
create policy "cr_network_schedule_read" on public.podcast_documentary_festival_network_schedule for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid())));
create policy "cr_network_schedule_manage" on public.podcast_documentary_festival_network_schedule for all to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','producer','stage_manager'))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in ('director','producer','stage_manager')));
do $$ declare t text; begin foreach t in array array['podcast_documentary_festival_camera_routes','podcast_documentary_festival_program_handoffs','podcast_documentary_festival_network_incidents','podcast_documentary_festival_archive_handoffs'] loop
 execute format('create policy %I on public.%I for select to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid())))',t||'_read',t);
 execute format('create policy %I on public.%I for all to authenticated using(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in (''director'',''producer'',''stage_manager''))) with check(exists(select 1 from public.podcast_documentary_festivals f where f.id=festival_id and f.created_by=(select auth.uid())) or exists(select 1 from public.podcast_documentary_festival_staff s where s.festival_id=festival_id and s.user_id=(select auth.uid()) and s.role in (''director'',''producer'',''stage_manager'')))',t||'_manage',t);
 end loop; end $$;
do $$ declare t text; begin foreach t in array array['podcast_documentary_festival_studios','podcast_documentary_festival_network_assignments','podcast_documentary_festival_network_schedule','podcast_documentary_festival_camera_routes','podcast_documentary_festival_program_handoffs','podcast_documentary_festival_network_incidents','podcast_documentary_festival_archive_handoffs'] loop
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then execute format('alter publication supabase_realtime add table public.%I',t); end if;
 end loop; end $$;