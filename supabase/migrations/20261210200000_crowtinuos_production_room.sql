alter table public.crowtinuos_scenes
 add column if not exists script_text text not null default '' check(char_length(script_text)<=20000),
 add column if not exists director_notes text not null default '' check(char_length(director_notes)<=8000);
create table if not exists public.crowtinuos_scene_recordings (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 scene_id uuid not null references public.crowtinuos_scenes(id) on delete cascade,
 take_number integer not null check(take_number>0),
 audio_path text not null,
 mime_type text,
 duration_seconds integer not null default 0 check(duration_seconds>=0),
 submitted_by uuid not null references auth.users(id) on delete restrict,
 status text not null default 'submitted' check(status in ('submitted','changes_requested','approved')),
 director_note text not null default '' check(char_length(director_note)<=3000),
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 unique(scene_id,take_number)
);
create index if not exists crowtinuos_scene_recordings_project on public.crowtinuos_scene_recordings(project_id,scene_id,take_number);
alter table public.crowtinuos_scene_recordings enable row level security;
revoke all on public.crowtinuos_scene_recordings from anon,authenticated;
grant select,insert,update on public.crowtinuos_scene_recordings to authenticated;
drop policy if exists "Accepted Crowtinuos members read scene takes" on public.crowtinuos_scene_recordings;
create policy "Accepted Crowtinuos members read scene takes" on public.crowtinuos_scene_recordings for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "Creators submit their own scene takes" on public.crowtinuos_scene_recordings;
create policy "Creators submit their own scene takes" on public.crowtinuos_scene_recordings for insert to authenticated with check(submitted_by=(select auth.uid()) and status='submitted' and reviewed_by is null and reviewed_at is null and private.neverending_is_member(project_id) and exists(select 1 from public.crowtinuos_scenes s where s.id=crowtinuos_scene_recordings.scene_id and s.project_id=crowtinuos_scene_recordings.project_id));
drop policy if exists "Project editors review scene takes" on public.crowtinuos_scene_recordings;
create policy "Project editors review scene takes" on public.crowtinuos_scene_recordings for update to authenticated using(private.neverending_can_edit(project_id)) with check(private.neverending_can_edit(project_id));
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crowtinuos_scene_recordings')
 then alter publication supabase_realtime add table public.crowtinuos_scene_recordings; end if;
end $$;