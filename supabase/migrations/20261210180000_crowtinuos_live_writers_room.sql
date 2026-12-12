create table if not exists public.crowtinuos_session_notes (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null unique references public.neverending_projects(id) on delete cascade,
 content text not null default '' check(char_length(content)<=12000),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table public.crowtinuos_session_notes enable row level security;
revoke all on public.crowtinuos_session_notes from anon,authenticated;
grant select,insert,update on public.crowtinuos_session_notes to authenticated;
drop policy if exists "Accepted Crowtinuos collaborators read session notes" on public.crowtinuos_session_notes;
create policy "Accepted Crowtinuos collaborators read session notes" on public.crowtinuos_session_notes for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "Accepted Crowtinuos collaborators create session notes" on public.crowtinuos_session_notes;
create policy "Accepted Crowtinuos collaborators create session notes" on public.crowtinuos_session_notes for insert to authenticated with check(updated_by=(select auth.uid()) and private.neverending_is_member(project_id));
drop policy if exists "Accepted Crowtinuos collaborators update session notes" on public.crowtinuos_session_notes;
create policy "Accepted Crowtinuos collaborators update session notes" on public.crowtinuos_session_notes for update to authenticated using(private.neverending_is_member(project_id)) with check(updated_by=(select auth.uid()) and private.neverending_is_member(project_id));
create or replace function private.crowtinuos_touch_session_notes()
returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end; $$;
revoke all on function private.crowtinuos_touch_session_notes() from public,anon,authenticated;
drop trigger if exists crowtinuos_session_notes_touch on public.crowtinuos_session_notes;
create trigger crowtinuos_session_notes_touch before update on public.crowtinuos_session_notes for each row execute function private.crowtinuos_touch_session_notes();
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crowtinuos_session_notes')
 then alter publication supabase_realtime add table public.crowtinuos_session_notes; end if;
end $$;
drop policy if exists "Accepted Crowtinuos members receive live room events" on realtime.messages;
create policy "Accepted Crowtinuos members receive live room events" on realtime.messages for select to authenticated using (
 extension in ('presence','broadcast')
 and exists(select 1 from public.neverending_projects p where p.id::text=split_part(realtime.topic(),':',2) and realtime.topic() like 'crowtinuos:%' and private.neverending_is_member(p.id))
);
drop policy if exists "Accepted Crowtinuos members send live room events" on realtime.messages;
create policy "Accepted Crowtinuos members send live room events" on realtime.messages for insert to authenticated with check (
 extension in ('presence','broadcast')
 and exists(select 1 from public.neverending_projects p where p.id::text=split_part(realtime.topic(),':',2) and realtime.topic() like 'crowtinuos:%' and private.neverending_is_member(p.id))
);