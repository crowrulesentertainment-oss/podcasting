create table if not exists public.crowtinuos_scenes (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 story_document_id uuid references public.neverending_story_documents(id) on delete set null,
 sequence_no integer not null default 1 check(sequence_no>0),
 title text not null check(char_length(title) between 1 and 160),
 synopsis text not null default '' check(char_length(synopsis)<=5000),
 status text not null default 'idea' check(status in ('idea','drafting','ready_to_record','recorded','approved')),
 assigned_to uuid references auth.users(id) on delete set null,
 created_by uuid not null references auth.users(id) on delete restrict,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(project_id,sequence_no)
);
create index if not exists crowtinuos_scenes_project_order on public.crowtinuos_scenes(project_id,sequence_no);
alter table public.crowtinuos_scenes enable row level security;
revoke all on public.crowtinuos_scenes from anon,authenticated;
grant select,insert,update,delete on public.crowtinuos_scenes to authenticated;
drop policy if exists "Accepted Crowtinuos members read scenes" on public.crowtinuos_scenes;
create policy "Accepted Crowtinuos members read scenes" on public.crowtinuos_scenes for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "Accepted Crowtinuos members create scenes" on public.crowtinuos_scenes;
create policy "Accepted Crowtinuos members create scenes" on public.crowtinuos_scenes for insert to authenticated with check(created_by=(select auth.uid()) and updated_by=(select auth.uid()) and private.neverending_is_member(project_id) and (assigned_to is null or exists(select 1 from public.neverending_members m where m.project_id=crowtinuos_scenes.project_id and m.user_id=crowtinuos_scenes.assigned_to and m.invitation_status='accepted')));
drop policy if exists "Accepted Crowtinuos members update scenes" on public.crowtinuos_scenes;
create policy "Accepted Crowtinuos members update scenes" on public.crowtinuos_scenes for update to authenticated using(private.neverending_is_member(project_id)) with check(updated_by=(select auth.uid()) and private.neverending_is_member(project_id) and (assigned_to is null or exists(select 1 from public.neverending_members m where m.project_id=crowtinuos_scenes.project_id and m.user_id=crowtinuos_scenes.assigned_to and m.invitation_status='accepted')));
drop policy if exists "Project editors delete scenes" on public.crowtinuos_scenes;
create policy "Project editors delete scenes" on public.crowtinuos_scenes for delete to authenticated using(private.neverending_can_edit(project_id));
create or replace function private.crowtinuos_touch_scene()
returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end; $$;
revoke all on function private.crowtinuos_touch_scene() from public,anon,authenticated;
drop trigger if exists crowtinuos_scenes_touch on public.crowtinuos_scenes;
create trigger crowtinuos_scenes_touch before update on public.crowtinuos_scenes for each row execute function private.crowtinuos_touch_scene();
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crowtinuos_scenes')
 then alter publication supabase_realtime add table public.crowtinuos_scenes; end if;
end $$;