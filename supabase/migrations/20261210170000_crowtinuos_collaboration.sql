create table if not exists public.crowtinuos_collaboration (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 document_id uuid references public.neverending_story_documents(id) on delete set null,
 entry_type text not null check(entry_type in ('comment','suggestion','decision')),
 body text not null check(char_length(body) between 1 and 4000),
 proposed_title text check(proposed_title is null or char_length(proposed_title)<=140),
 proposed_content text check(proposed_content is null or char_length(proposed_content)<=8000),
 status text not null default 'open' check(status in ('open','approved','rejected')),
 author_id uuid not null references auth.users(id) on delete cascade,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint crowtinuos_suggestion_payload check(entry_type <> 'suggestion' or (document_id is not null and proposed_content is not null))
);
create index if not exists crowtinuos_collaboration_project_created_idx on public.crowtinuos_collaboration(project_id,created_at desc);
alter table public.crowtinuos_collaboration enable row level security;
revoke all on public.crowtinuos_collaboration from anon,authenticated;
grant select,insert,update on public.crowtinuos_collaboration to authenticated;
drop policy if exists "Accepted collaborators read Crowtinuos discussions" on public.crowtinuos_collaboration;
create policy "Accepted collaborators read Crowtinuos discussions" on public.crowtinuos_collaboration for select to authenticated using(private.neverending_is_member(project_id));
drop policy if exists "Accepted collaborators contribute to Crowtinuos discussions" on public.crowtinuos_collaboration;
create policy "Accepted collaborators contribute to Crowtinuos discussions" on public.crowtinuos_collaboration for insert to authenticated with check(author_id=(select auth.uid()) and private.neverending_is_member(project_id) and (entry_type <> 'decision' or private.neverending_can_edit(project_id)));
drop policy if exists "Project editors review Crowtinuos suggestions" on public.crowtinuos_collaboration;
create policy "Project editors review Crowtinuos suggestions" on public.crowtinuos_collaboration for update to authenticated using(private.neverending_can_edit(project_id)) with check(private.neverending_can_edit(project_id));
create or replace function private.crowtinuos_touch_collaboration()
returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end; $$;
revoke all on function private.crowtinuos_touch_collaboration() from public,anon,authenticated;
drop trigger if exists crowtinuos_collaboration_touch on public.crowtinuos_collaboration;
create trigger crowtinuos_collaboration_touch before update on public.crowtinuos_collaboration for each row execute function private.crowtinuos_touch_collaboration();
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crowtinuos_collaboration')
 then alter publication supabase_realtime add table public.crowtinuos_collaboration; end if;
end $$;
create or replace function public.crowtinuos_review_suggestion(p_entry_id uuid,p_decision text)
returns void language plpgsql security invoker set search_path='' as $$
declare e public.crowtinuos_collaboration%rowtype;
begin
 if p_decision not in ('approved','rejected') then raise exception 'Invalid review decision'; end if;
 select * into e from public.crowtinuos_collaboration where id=p_entry_id for update;
 if not found then raise exception 'Suggestion not found'; end if;
 if e.entry_type <> 'suggestion' or e.status <> 'open' then raise exception 'Suggestion is no longer open'; end if;
 if not private.neverending_can_edit(e.project_id) then raise exception 'Only project editors can review suggestions'; end if;
 if p_decision='approved' then
  update public.neverending_story_documents set title=coalesce(e.proposed_title,title),content=e.proposed_content
  where id=e.document_id and project_id=e.project_id;
  if not found then raise exception 'The original Story Bible entry no longer exists'; end if;
 end if;
 update public.crowtinuos_collaboration set status=p_decision,reviewed_by=(select auth.uid()),reviewed_at=now() where id=e.id;
end; $$;
revoke all on function public.crowtinuos_review_suggestion(uuid,text) from public,anon;
grant execute on function public.crowtinuos_review_suggestion(uuid,text) to authenticated;
