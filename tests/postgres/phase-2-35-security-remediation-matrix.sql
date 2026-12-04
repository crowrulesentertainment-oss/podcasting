-- Phase 2.35 candidate-only security contract matrix.
-- Uses isolated synthetic objects; does not alter application tables or production.
\set ON_ERROR_STOP on
begin;

drop schema if exists candidate_security cascade;
create schema candidate_security;
grant usage on schema candidate_security to anon, authenticated;

create table candidate_security.episodes (
  id uuid primary key,
  title text not null,
  podcast_published boolean not null,
  episode_status text not null,
  is_published boolean not null,
  is_active boolean not null,
  access_level text not null,
  author_email text,
  audio_url text,
  production_stage text
);

alter table candidate_security.episodes enable row level security;
create policy candidate_public_episode_rows on candidate_security.episodes
  for select to anon, authenticated
  using (
    podcast_published
    and episode_status = 'published'
    and is_published
    and is_active
    and access_level = 'free'
  );

grant select (id, title, podcast_published, episode_status, is_published, is_active, access_level)
  on candidate_security.episodes to anon, authenticated;
create view candidate_security.public_episodes
  with (security_invoker = true) as
  select id, title
  from candidate_security.episodes
  where podcast_published
    and episode_status = 'published'
    and is_published
    and is_active
    and access_level = 'free';
grant select on candidate_security.public_episodes to anon, authenticated;

insert into candidate_security.episodes
  (id,title,podcast_published,episode_status,is_published,is_active,access_level,author_email,audio_url,production_stage)
values
 ('00000000-0000-0000-0000-000000000101','Public free',true,'published',true,true,'free','private@example.test','https://private.invalid/free.mp3','complete'),
 ('00000000-0000-0000-0000-000000000102','Premium',true,'published',true,true,'premium','private@example.test','https://private.invalid/premium.mp3','complete'),
 ('00000000-0000-0000-0000-000000000103','Draft',true,'draft',false,true,'free','private@example.test','https://private.invalid/draft.mp3','editing'),
 ('00000000-0000-0000-0000-000000000104','Inactive',true,'published',true,false,'free','private@example.test','https://private.invalid/inactive.mp3','complete'),
 ('00000000-0000-0000-0000-000000000105','Unpublished parent',false,'published',true,true,'free','private@example.test','https://private.invalid/parent.mp3','complete');

create table candidate_security.audio_objects (
  object_name text primary key,
  owner_id uuid,
  is_public boolean not null default false
);
alter table candidate_security.audio_objects enable row level security;
create policy candidate_audio_read on candidate_security.audio_objects
  for select to anon, authenticated
  using (is_public or owner_id = auth.uid());
grant select on candidate_security.audio_objects to anon, authenticated;

insert into candidate_security.audio_objects(object_name,owner_id,is_public) values
 ('public/free.mp3',null,true),
 ('private/owner.mp3','00000000-0000-0000-0000-000000000201',false),
 ('private/other.mp3','00000000-0000-0000-0000-000000000202',false);

create function candidate_security.authenticated_workspace_probe()
returns boolean
language sql
stable
as $$ select auth.uid() is not null $$;
revoke all on function candidate_security.authenticated_workspace_probe() from public;
grant execute on function candidate_security.authenticated_workspace_probe() to authenticated;

-- Anonymous listener: only free/published/active rows and safe columns.
set local role anon;
do $$
declare n integer;
begin
  select count(*) into n from candidate_security.public_episodes;
  if n <> 1 then raise exception 'anon public catalog expected 1 row, received %',n; end if;
  if has_column_privilege('anon','candidate_security.episodes','author_email','select')
     or has_column_privilege('anon','candidate_security.episodes','audio_url','select')
     or has_column_privilege('anon','candidate_security.episodes','production_stage','select') then
    raise exception 'anon unexpectedly has sensitive episode column access';
  end if;
  select count(*) into n from candidate_security.audio_objects;
  if n <> 1 then raise exception 'anon audio access expected only 1 public object, received %',n; end if;
  if has_function_privilege('anon','candidate_security.authenticated_workspace_probe()','execute') then
    raise exception 'anon unexpectedly has workspace RPC execute';
  end if;
end $$;
reset role;

-- Authenticated owner: public catalog plus only their private object.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000201',true);
do $$
declare n integer;
begin
  select count(*) into n from candidate_security.public_episodes;
  if n <> 1 then raise exception 'authenticated public catalog expected 1 row, received %',n; end if;
  select count(*) into n from candidate_security.audio_objects;
  if n <> 2 then raise exception 'owner audio access expected public + own private object, received %',n; end if;
  if not candidate_security.authenticated_workspace_probe() then
    raise exception 'authenticated workspace RPC probe did not recognize session';
  end if;
end $$;
reset role;

-- A different signed-in user cannot see the first owner's private object.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000202',true);
do $$
declare n integer;
begin
  select count(*) into n from candidate_security.audio_objects;
  if n <> 2 then raise exception 'second owner should see public + own private object, received %',n; end if;
end $$;
reset role;

rollback;
