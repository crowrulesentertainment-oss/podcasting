create table if not exists public.neverending_follows (
 user_id uuid not null references auth.users(id) on delete cascade,
 project_id uuid not null references public.neverending_projects(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(user_id,project_id)
);
create index if not exists neverending_follows_project_idx on public.neverending_follows(project_id,created_at desc);
alter table public.neverending_follows enable row level security;
grant select,insert,delete on public.neverending_follows to authenticated;
drop policy if exists "Listeners read their own NeverEnding follows" on public.neverending_follows;
create policy "Listeners read their own NeverEnding follows" on public.neverending_follows for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Listeners follow public NeverEnding stories" on public.neverending_follows;
create policy "Listeners follow public NeverEnding stories" on public.neverending_follows for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.neverending_projects p where p.id=project_id and p.visibility='public' and p.status in ('active','completed')));
drop policy if exists "Listeners unfollow their own stories" on public.neverending_follows;
create policy "Listeners unfollow their own stories" on public.neverending_follows for delete to authenticated using(user_id=(select auth.uid()));
