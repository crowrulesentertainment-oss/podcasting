-- Phase 3.13 — disposable PostgreSQL integration harness.
-- This file creates only minimal Supabase-compatible roles/tables and synthetic fixtures.
-- It is intended for an ephemeral CI database, never a linked or hosted project.

do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end
$$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;

create table public.podcast_episodes (
  id uuid primary key,
  podcast_id uuid not null,
  title text not null
);

create table public.podcast_episode_editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  episode_id uuid not null,
  submitted_by uuid not null,
  reviewer_id uuid,
  status text not null,
  feedback text,
  submitted_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.podcast_creator_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  podcast_id uuid,
  episode_id uuid,
  notification_type text not null,
  title text not null,
  message text not null,
  action_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint podcast_creator_notifications_notification_type_check
    check (notification_type in ('follower','subscriber','milestone','revenue','publishing','distribution','system'))
);

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.podcast_episode_editorial_reviews to service_role;
grant select on public.podcast_episodes to service_role;
grant select, insert, update, delete on public.podcast_creator_notifications to service_role;

insert into auth.users(id) values
  ('30000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000003')
on conflict do nothing;

insert into public.podcast_episodes(id,podcast_id,title) values
  ('20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Phase 3.13 disposable test episode')
on conflict do nothing;

insert into public.podcast_episode_editorial_reviews
  (id,episode_id,submitted_by,reviewer_id,status,feedback,submitted_version,created_at,updated_at)
values
  ('10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001',
   '30000000-0000-4000-8000-000000000001',
   '30000000-0000-4000-8000-000000000002',
   'in_review',null,1,clock_timestamp(),clock_timestamp())
on conflict do nothing;
