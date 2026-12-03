-- Disposable PostgreSQL fixture for the episode-draft integration suite.
-- This database is created by the GitHub Actions job and is never production.
create role anon nologin;
create role authenticated nologin;

create schema auth;
create schema private;

create table auth.users (
  id uuid primary key
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table public.podcast_episodes (
  id uuid primary key,
  podcast_id uuid not null,
  updated_at timestamptz not null default now()
);

create table private.cr_test_podcast_permissions (
  podcast_id uuid not null,
  user_id uuid not null,
  primary key (podcast_id, user_id)
);

create or replace function private.can_manage_podcast(p_podcast_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, private, auth
as $$
  select exists (
    select 1
    from private.cr_test_podcast_permissions p
    where p.podcast_id = p_podcast_id
      and p.user_id = auth.uid()
  )
$$;

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function private.can_manage_podcast(uuid) to anon, authenticated;

insert into auth.users(id) values
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-000000000004');

insert into public.podcast_episodes(id, podcast_id, updated_at) values
  ('00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000010',
   '2000-01-01T00:00:00Z'::timestamptz);

insert into private.cr_test_podcast_permissions(podcast_id, user_id) values
  ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000004');
