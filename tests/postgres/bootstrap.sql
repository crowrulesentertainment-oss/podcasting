-- Disposable PostgreSQL fixture mirroring the production authorization path.
-- This database is created by GitHub Actions and is never production.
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

create table public.members (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete set null
);

create table public.creators (
  id uuid primary key,
  member_id uuid references public.members(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.podcasts (
  id uuid primary key,
  creator_id uuid references public.creators(id) on delete set null
);

create table public.podcast_creators (
  id uuid primary key,
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  role text not null default 'host',
  can_manage boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.podcast_episodes (
  id uuid primary key,
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- These definitions intentionally match the production helper logic and
-- owner/search_path model, including creator-profile -> member -> auth user.
create or replace function private.ensure_podcast_creator()
returns uuid
language plpgsql
stable
security definer
set search_path = public, private
as $function$
declare
  v_creator_id uuid;
begin
  if auth.uid() is null then
    return null;
  end if;

  select c.id
    into v_creator_id
  from public.creators c
  join public.members m on m.id = c.member_id
  where m.user_id = auth.uid()
    and coalesce(c.is_active, true) = true
  order by c.created_at asc
  limit 1;

  return v_creator_id;
end;
$function$;

create or replace function private.can_manage_podcast(p_podcast_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $function$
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
$function$;

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function private.ensure_podcast_creator() to authenticated;
grant execute on function private.can_manage_podcast(uuid) to authenticated;

insert into auth.users(id) values
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-000000000004');

insert into public.members(id, user_id) values
  ('00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000004');

insert into public.creators(id, member_id, is_active, created_at) values
  ('00000000-0000-0000-0000-000000000030',
   '00000000-0000-0000-0000-000000000020',
   true,
   '2000-01-01T00:00:00Z'::timestamptz);

insert into public.podcasts(id, creator_id) values
  ('00000000-0000-0000-0000-000000000010',
   '00000000-0000-0000-0000-000000000030');

insert into public.podcast_creators(
  id, podcast_id, user_id, member_id, role, can_manage
) values (
  '00000000-0000-0000-0000-000000000040',
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-000000000021',
  'manager',
  true
);

insert into public.podcast_episodes(id, podcast_id, updated_at) values
  ('00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000010',
   '2000-01-01T00:00:00Z'::timestamptz);
