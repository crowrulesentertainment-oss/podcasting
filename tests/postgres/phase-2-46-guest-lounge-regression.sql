-- Phase 2.46 Guest Lounge authorization regression.
-- Runs only in the disposable PostgreSQL integration database.
\set ON_ERROR_STOP on

create or replace function private.cr_platform_is_admin_impl()
returns boolean language sql stable as $$ select false $$;
create or replace function private.can_manage_podcast(p_podcast_id uuid)
returns boolean language sql stable as $$ select false $$;
grant usage on schema private to authenticated;
grant execute on function private.cr_platform_is_admin_impl() to authenticated;
grant execute on function private.can_manage_podcast(uuid) to authenticated;

create table public.podcast_guest_profiles (
 id uuid primary key, user_id uuid not null unique, display_name text not null,
 headline text not null default '', bio text not null default '', topics text[] not null default '{}',
 website_url text, timezone text not null default 'UTC', status text not null default 'pending',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 is_published boolean not null default false, avatar_url text
);
create table public.podcast_guest_collaborations (
 id uuid primary key, podcast_id uuid not null, creator_user_id uuid not null, guest_user_id uuid not null,
 title text not null, invitation_message text not null default '', proposed_at timestamptz,
 timezone text not null default 'UTC', status text not null default 'invited',
 guest_instructions text not null default '', created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.podcast_guest_recording_rooms (
 id uuid primary key, collaboration_id uuid not null, podcast_id uuid not null,
 creator_user_id uuid not null, guest_user_id uuid not null, episode_outline text not null default '',
 guest_questions text[] not null default '{}', recording_status text not null default 'preparing',
 guest_ready boolean not null default false, creator_ready boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.podcast_guest_applications (
 id uuid primary key, user_id uuid not null, contact_email text not null,
 application_note text not null default '', status text not null default 'pending',
 admin_note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.podcast_guest_threads (
 id uuid primary key, creator_user_id uuid not null, guest_user_id uuid not null,
 creator_profile_id uuid not null, guest_profile_id uuid not null, status text not null default 'open',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.podcast_guest_messages (
 id uuid primary key, thread_id uuid not null, sender_id uuid not null,
 body text not null, created_at timestamptz not null default now()
);

alter table public.podcast_guest_profiles enable row level security;
alter table public.podcast_guest_collaborations enable row level security;
alter table public.podcast_guest_recording_rooms enable row level security;
alter table public.podcast_guest_applications enable row level security;
alter table public.podcast_guest_threads enable row level security;
alter table public.podcast_guest_messages enable row level security;

create policy "Approved guest profiles are public" on public.podcast_guest_profiles
 for select to anon, authenticated using (status='approved');
create policy "Guests read own profile" on public.podcast_guest_profiles
 for select to authenticated using (user_id=auth.uid());
create policy "Guests create own pending profile" on public.podcast_guest_profiles
 for insert to authenticated with check (user_id=auth.uid() and status='pending');
create policy "Guests update own profile" on public.podcast_guest_profiles
 for update to authenticated using (user_id=auth.uid())
 with check (user_id=auth.uid() and status in ('pending','approved'));
create policy "Podcast admins manage guest profiles" on public.podcast_guest_profiles
 for all to authenticated using (private.cr_platform_is_admin_impl())
 with check (private.cr_platform_is_admin_impl());

create policy "Participants read collaborations" on public.podcast_guest_collaborations
 for select to authenticated using (guest_user_id=auth.uid() or creator_user_id=auth.uid());
create policy "Guests respond to invitations" on public.podcast_guest_collaborations
 for update to authenticated using (guest_user_id=auth.uid())
 with check (guest_user_id=auth.uid() and status in ('accepted','declined'));
create policy "Creators manage collaborations" on public.podcast_guest_collaborations
 for update to authenticated using (creator_user_id=auth.uid() or private.can_manage_podcast(podcast_id))
 with check (creator_user_id=auth.uid() or private.can_manage_podcast(podcast_id));

create policy "Guest room participants read" on public.podcast_guest_recording_rooms
 for select to authenticated using (creator_user_id=auth.uid() or guest_user_id=auth.uid());
create policy "Guest room participants update" on public.podcast_guest_recording_rooms
 for update to authenticated using (creator_user_id=auth.uid() or guest_user_id=auth.uid())
 with check (creator_user_id=auth.uid() or guest_user_id=auth.uid());

grant select, insert, update on public.podcast_guest_profiles,
 public.podcast_guest_collaborations, public.podcast_guest_recording_rooms,
 public.podcast_guest_applications, public.podcast_guest_threads, public.podcast_guest_messages
 to authenticated;
grant select on public.podcast_guest_profiles to anon;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

insert into public.podcast_guest_profiles(id,user_id,display_name,status,is_published)
values
 ('00000000-0000-0000-0000-000000004601','00000000-0000-0000-0000-000000000002','Guest One','approved',false),
 ('00000000-0000-0000-0000-000000004602','00000000-0000-0000-0000-000000000003','Guest Two','approved',true);
insert into public.podcast_guest_collaborations(id,podcast_id,creator_user_id,guest_user_id,title)
values ('00000000-0000-0000-0000-000000004611','00000000-0000-0000-0000-000000000010',
 '00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002','Original invitation');
insert into public.podcast_guest_recording_rooms(id,collaboration_id,podcast_id,creator_user_id,guest_user_id,episode_outline)
values ('00000000-0000-0000-0000-000000004621','00000000-0000-0000-0000-000000004611',
 '00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000004',
 '00000000-0000-0000-0000-000000000002','Host outline');

\ir ../../supabase/drafts/phase-2-46-guest-lounge-owner-authorization.sql

-- Guest may edit public-facing profile content, but cannot self-publish.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
update public.podcast_guest_profiles set display_name='Guest One Updated'
 where user_id=auth.uid();
do $$
begin
  begin
    update public.podcast_guest_profiles set is_published=true where user_id=auth.uid();
    raise exception 'FAIL: guest self-publication was accepted';
  exception when sqlstate '42501' then null;
  end;
  if (select is_published from public.podcast_guest_profiles where user_id=auth.uid()) then
    raise exception 'FAIL: guest profile became public';
  end if;
end $$;

-- Guest may accept an outstanding invitation, but may not rewrite its metadata.
update public.podcast_guest_collaborations set status='accepted'
 where id='00000000-0000-0000-0000-000000004611';
do $$
begin
  begin
    update public.podcast_guest_collaborations set title='Hijacked title'
     where id='00000000-0000-0000-0000-000000004611';
    raise exception 'FAIL: guest invitation metadata edit was accepted';
  exception when sqlstate '42501' then null;
  end;
  if (select title from public.podcast_guest_collaborations where id='00000000-0000-0000-0000-000000004611') <> 'Original invitation' then
    raise exception 'FAIL: invitation title changed';
  end if;
end $$;

-- Guest may mark readiness once, but may not change host-controlled room fields.
update public.podcast_guest_recording_rooms set guest_ready=true
 where id='00000000-0000-0000-0000-000000004621';
do $$
begin
  begin
    update public.podcast_guest_recording_rooms set creator_ready=true
     where id='00000000-0000-0000-0000-000000004621';
    raise exception 'FAIL: guest changed creator readiness';
  exception when sqlstate '42501' then null;
  end;
  if not (select guest_ready from public.podcast_guest_recording_rooms where id='00000000-0000-0000-0000-000000004621') then
    raise exception 'FAIL: guest readiness acknowledgement missing';
  end if;
end $$;
reset role;

-- Creator remains able to edit host-owned room preparation fields.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
update public.podcast_guest_recording_rooms set episode_outline='Updated by host', creator_ready=true
 where id='00000000-0000-0000-0000-000000004621';
reset role;

-- Public discovery excludes approved profiles that have not opted into publication.
set role anon;
do $$
declare n integer;
begin
 select count(*) into n from public.podcast_guest_profiles;
 if n <> 1 then raise exception 'FAIL: expected one approved published profile, found %',n; end if;
end $$;
reset role;

select 'PASS: Phase 2.46 Guest Lounge owner authorization and publication tests.' as result;
