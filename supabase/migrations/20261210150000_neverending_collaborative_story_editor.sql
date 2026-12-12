create table if not exists public.neverending_story_documents (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 doc_type text not null check (doc_type in ('character','plot','timeline','continuity')),
 title text not null check (char_length(title) between 1 and 140),
 content text not null check (char_length(content) between 1 and 8000),
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists neverending_story_documents_project_type_updated_idx
 on public.neverending_story_documents(project_id,doc_type,updated_at desc);
alter table public.neverending_story_documents enable row level security;
revoke all on public.neverending_story_documents from anon,authenticated;
grant select,insert,update,delete on public.neverending_story_documents to authenticated;
drop policy if exists "Accepted members read story documents" on public.neverending_story_documents;
create policy "Accepted members read story documents" on public.neverending_story_documents
 for select to authenticated using (private.neverending_is_member(project_id));
drop policy if exists "Project editors create story documents" on public.neverending_story_documents;
create policy "Project editors create story documents" on public.neverending_story_documents
 for insert to authenticated with check (created_by=(select auth.uid()) and private.neverending_can_edit(project_id));
drop policy if exists "Project editors update story documents" on public.neverending_story_documents;
create policy "Project editors update story documents" on public.neverending_story_documents
 for update to authenticated using (private.neverending_can_edit(project_id)) with check (private.neverending_can_edit(project_id));
drop policy if exists "Project editors delete story documents" on public.neverending_story_documents;
create policy "Project editors delete story documents" on public.neverending_story_documents
 for delete to authenticated using (private.neverending_can_edit(project_id));
create or replace function private.neverending_touch_story_document()
returns trigger language plpgsql security definer set search_path='' as $$
begin new.updated_at=now(); return new; end; $$;
revoke all on function private.neverending_touch_story_document() from public,anon,authenticated;
drop trigger if exists neverending_story_document_touch on public.neverending_story_documents;
create trigger neverending_story_document_touch before update on public.neverending_story_documents
 for each row execute function private.neverending_touch_story_document();
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='neverending_story_documents')
 then alter publication supabase_realtime add table public.neverending_story_documents; end if;
end $$;
