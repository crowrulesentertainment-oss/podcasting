create table if not exists public.crowtinuos_final_cuts (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 version integer not null check(version>0),
 title text not null default 'Final Cut' check(char_length(title) between 1 and 160),
 source_take_ids uuid[] not null check(cardinality(source_take_ids)>0 and cardinality(source_take_ids)<=200),
 source_snapshot jsonb not null default '[]'::jsonb,
 transition_ms integer not null default 500 check(transition_ms between 0 and 5000),
 sound_effect_path text,
 sound_effect_volume numeric(4,3) not null default 0.250 check(sound_effect_volume between 0 and 1),
 master_audio_path text not null,
 duration_seconds integer not null check(duration_seconds>0),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 unique(project_id,version)
);
create index if not exists crowtinuos_final_cuts_project on public.crowtinuos_final_cuts(project_id,version desc);
alter table public.crowtinuos_final_cuts enable row level security;
revoke all on public.crowtinuos_final_cuts from anon,authenticated;
grant select,insert on public.crowtinuos_final_cuts to authenticated;
drop policy if exists "Accepted Crowtinuos members read final cuts" on public.crowtinuos_final_cuts;
create policy "Accepted Crowtinuos members read final cuts" on public.crowtinuos_final_cuts for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "Project editors create final cuts" on public.crowtinuos_final_cuts;
create policy "Project editors create final cuts" on public.crowtinuos_final_cuts for insert to authenticated with check(
 created_by=(select auth.uid()) and private.neverending_can_edit(project_id)
 and cardinality(source_take_ids)=(select count(distinct u.take_id) from unnest(source_take_ids) as u(take_id) join public.crowtinuos_scene_recordings r on r.id=u.take_id where r.project_id=crowtinuos_final_cuts.project_id and r.status='approved')
);
create or replace function private.crowtinuos_validate_final_cut()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.project_id is distinct from old.project_id or new.version is distinct from old.version
 or new.source_take_ids is distinct from old.source_take_ids
 or new.source_snapshot is distinct from old.source_snapshot
 or new.master_audio_path is distinct from old.master_audio_path
 or new.duration_seconds is distinct from old.duration_seconds
 or new.created_by is distinct from old.created_by
 or new.created_at is distinct from old.created_at
 or new.id is distinct from old.id
 then raise exception 'Final cut source and render metadata are immutable'; end if;
 return new;
end; $$;
revoke all on function private.crowtinuos_validate_final_cut() from public,anon,authenticated;
drop trigger if exists crowtinuos_final_cut_immutable on public.crowtinuos_final_cuts;
create trigger crowtinuos_final_cut_immutable before update on public.crowtinuos_final_cuts for each row execute function private.crowtinuos_validate_final_cut();

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crowtinuos_final_cuts')
 then alter publication supabase_realtime add table public.crowtinuos_final_cuts; end if;
end $$;
