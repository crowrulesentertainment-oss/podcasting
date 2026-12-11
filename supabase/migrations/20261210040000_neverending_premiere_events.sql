create table if not exists public.neverending_event_comments (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check (char_length(btrim(body)) between 1 and 1200),
 created_at timestamptz not null default now()
);
create index if not exists neverending_event_comments_project_created_idx
 on public.neverending_event_comments(project_id,created_at desc);
alter table public.neverending_event_comments enable row level security;
grant select on public.neverending_event_comments to anon,authenticated;
grant insert,delete on public.neverending_event_comments to authenticated;
drop policy if exists "NeverEnding event comments visible on public stories" on public.neverending_event_comments;
create policy "NeverEnding event comments visible on public stories"
on public.neverending_event_comments for select to anon,authenticated
using (exists(select 1 from public.neverending_projects p where p.id=project_id and p.visibility='public' and p.status in ('active','completed')));
drop policy if exists "Signed-in listeners comment on public stories" on public.neverending_event_comments;
create policy "Signed-in listeners comment on public stories"
on public.neverending_event_comments for insert to authenticated
with check (user_id=(select auth.uid()) and exists(select 1 from public.neverending_projects p where p.id=project_id and p.visibility='public' and p.status in ('active','completed')));
drop policy if exists "Authors or story owners remove comments" on public.neverending_event_comments;
create policy "Authors or story owners remove comments"
on public.neverending_event_comments for delete to authenticated
using (user_id=(select auth.uid()) or exists(select 1 from public.neverending_projects p where p.id=project_id and p.owner_id=(select auth.uid())));

do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='neverending_event_comments') then
  alter publication supabase_realtime add table public.neverending_event_comments;
 end if;
end $$;
