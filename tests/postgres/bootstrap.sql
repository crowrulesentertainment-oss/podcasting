-- Disposable PostgreSQL fixture for the episode-draft integration suite.
-- Mirrors the production creator/member/podcast authorization relationship.
-- This database is created by GitHub Actions and is never production.
create role anon nologin;
create role authenticated nologin;

create schema auth;
create schema private;

create table auth.users (
  id uuid primary key,
  email text unique
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub'
    ),
    ''
  )::uuid
$$;

create table public.members (
  id uuid primary key,
  user_id uuid unique,
  membership_type text not null default 'free',
  role text not null default 'member',
  status text not null default 'active',
  points bigint not null default 0,
  watch_minutes bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.creators (
  id uuid primary key,
  creator_code text not null,
  name text not null,
  slug text not null,
  role text not null,
  discipline text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  member_id uuid references public.members(id)
);

create table public.podcasts (
  id uuid primary key,
  creator_id uuid references public.creators(id),
  title text not null default 'Test Show'
);

create table public.podcast_creators (
  id uuid primary key,
  podcast_id uuid not null references public.podcasts(id),
  user_id uuid not null,
  role text not null,
  can_manage boolean not null default false,
  created_at timestamptz not null default now(),
  member_id uuid not null references public.members(id)
);

create table public.podcast_episodes (
  id uuid primary key,
  podcast_id uuid not null references public.podcasts(id),
  title text not null default 'Test Episode',
  updated_at timestamptz not null default now()
);

-- Production-shaped ownership resolver: members.user_id -> creators.member_id.
create or replace function private.ensure_podcast_creator()
returns uuid
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  v_creator_id uuid;
begin
  if auth.uid() is null then
    return null;
  end if;

  select c.id into v_creator_id
  from public.creators c
  join public.members m on m.id = c.member_id
  where m.user_id = auth.uid()
    and coalesce(c.is_active, true) = true
  order by c.created_at asc
  limit 1;

  return v_creator_id;
end;
$$;

-- Exact production authorization predicate, operating on disposable fixtures.
create or replace function private.can_manage_podcast(p_podcast_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select exists (
    select 1
    from public.podcasts p
    where p.id = p_podcast_id
      and (
        p.creator_id = private.ensure_podcast_creator()
        or exists (
          select 1
          from public.podcast_creators pc
          where pc.podcast_id = p.id
            and pc.user_id = auth.uid()
            and pc.can_manage = true
        )
      )
  )
$$;

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

insert into auth.users(id,email) values
  ('00000000-0000-0000-0000-000000000002','owner@example.test'),
  ('00000000-0000-0000-0000-000000000003','outsider@example.test'),
  ('00000000-0000-0000-0000-000000000004','manager@example.test'),
  ('00000000-0000-0000-0000-000000000005','editor@example.test'),
  ('00000000-0000-0000-0000-000000000006','new.editor@example.test');

insert into public.members(id, user_id) values
  ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000004'),
  ('00000000-0000-0000-0000-000000000016','00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000006');

insert into public.creators(
  id, creator_code, name, slug, role, discipline, is_active, member_id
) values (
  '00000000-0000-0000-0000-000000000011',
  'TEST-CREATOR', 'Test Creator', 'test-creator', 'host', 'podcasting', true,
  '00000000-0000-0000-0000-000000000012'
);

insert into public.podcasts(id, creator_id) values (
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000011'
);

insert into public.podcast_creators(
  id, podcast_id, user_id, role, can_manage, member_id
) values (
  '00000000-0000-0000-0000-000000000015',
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000004',
  'manager', true, '00000000-0000-0000-0000-000000000014'
);

insert into public.podcast_episodes(id, podcast_id, updated_at) values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000010',
  '2000-01-01T00:00:00Z'::timestamptz
);

-- A non-manager team editor is available to exercise reviewer-only permissions.
insert into public.podcast_creators(
  id,podcast_id,user_id,role,can_manage,member_id
) values (
  '00000000-0000-0000-0000-000000000021',
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000005',
  'editor',false,'00000000-0000-0000-0000-000000000016'
);

-- Inactive creator has a valid member link but must not retain podcast access.
insert into public.creators(
  id, creator_code, name, slug, role, discipline, is_active, member_id
) values (
  '00000000-0000-0000-0000-000000000017',
  'TEST-INACTIVE', 'Inactive Creator', 'inactive-creator', 'host', 'podcasting', false,
  '00000000-0000-0000-0000-000000000016'
);
insert into public.podcasts(id, creator_id) values (
  '00000000-0000-0000-0000-000000000018',
  '00000000-0000-0000-0000-000000000017'
);
insert into public.podcast_episodes(id, podcast_id, updated_at) values (
  '00000000-0000-0000-0000-000000000019',
  '00000000-0000-0000-0000-000000000018',
  '2000-01-01T00:00:00Z'::timestamptz
);
