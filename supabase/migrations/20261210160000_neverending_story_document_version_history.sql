create table if not exists public.neverending_story_document_versions (
 id uuid primary key default gen_random_uuid(),
 document_id uuid not null references public.neverending_story_documents(id) on delete cascade,
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 doc_type text not null check(doc_type in ('character','plot','timeline','continuity')),
 title text not null,
 content text not null,
 changed_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists neverending_story_document_versions_lookup_idx
 on public.neverending_story_document_versions(document_id,created_at desc);
alter table public.neverending_story_document_versions enable row level security;
revoke all on public.neverending_story_document_versions from anon,authenticated;
grant select on public.neverending_story_document_versions to authenticated;
drop policy if exists "Accepted members read story document versions" on public.neverending_story_document_versions;
create policy "Accepted members read story document versions" on public.neverending_story_document_versions
 for select to authenticated using(private.neverending_is_member(project_id));
create or replace function private.neverending_archive_story_document()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.title is distinct from new.title or old.content is distinct from new.content or old.doc_type is distinct from new.doc_type then
  insert into public.neverending_story_document_versions(document_id,project_id,doc_type,title,content,changed_by)
  values(old.id,old.project_id,old.doc_type,old.title,old.content,(select auth.uid()));
 end if;
 return new;
end; $$;
revoke all on function private.neverending_archive_story_document() from public,anon,authenticated;
drop trigger if exists neverending_story_document_archive on public.neverending_story_documents;
create trigger neverending_story_document_archive before update on public.neverending_story_documents
 for each row execute function private.neverending_archive_story_document();
create or replace function public.neverending_restore_story_document_version(p_version_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v public.neverending_story_document_versions%rowtype; v_id uuid;
begin
 select * into v from public.neverending_story_document_versions where id=p_version_id;
 if not found then raise exception 'Version not found'; end if;
 if not private.neverending_can_edit(v.project_id) then raise exception 'You do not have permission to restore this document'; end if;
 update public.neverending_story_documents
 set doc_type=v.doc_type,title=v.title,content=v.content
 where id=v.document_id and project_id=v.project_id returning id into v_id;
 if v_id is null then raise exception 'The original document no longer exists'; end if;
 return v_id;
end; $$;
revoke all on function public.neverending_restore_story_document_version(uuid) from public,anon;
grant execute on function public.neverending_restore_story_document_version(uuid) to authenticated;
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='neverending_story_document_versions')
 then alter publication supabase_realtime add table public.neverending_story_document_versions; end if;
end $$;
