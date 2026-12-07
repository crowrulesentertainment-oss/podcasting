-- Phase 3.82 — public catalog, creator ownership, and profile privacy.
-- Synthetic CI-only fixture. Never run against a hosted/production project.
\set ON_ERROR_STOP on
begin;
create schema phase382;
create or replace function auth.uid()
returns uuid language sql stable set search_path = pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase382.podcasts (
 id uuid primary key, creator_id uuid not null, title text not null,
 status text not null check (status in ('draft','published')),
 private_notes text not null
);
create table phase382.episodes (
 id uuid primary key, podcast_id uuid not null references phase382.podcasts(id),
 title text not null, status text not null check (status in ('draft','published')),
 private_audio_key text not null
);
create table phase382.profiles (
 user_id uuid primary key, display_name text not null,
 is_public boolean not null, private_email text not null
);
insert into phase382.podcasts values
 ('38210000-0000-4000-8000-000000000001','38220000-0000-4000-8000-000000000001','Alice Public Show','published','alice private production notes'),
 ('38210000-0000-4000-8000-000000000002','38220000-0000-4000-8000-000000000001','Alice Draft Show','draft','unreleased notes'),
 ('38210000-0000-4000-8000-000000000003','38220000-0000-4000-8000-000000000002','Bob Published Show','published','bob private notes'),
 ('38210000-0000-4000-8000-000000000004','38220000-0000-4000-8000-000000000002','Bob Draft Show','draft','bob unreleased notes');
insert into phase382.episodes values
 ('38230000-0000-4000-8000-000000000001','38210000-0000-4000-8000-000000000001','Alice Public Episode','published','private/alice.mp3'),
 ('38230000-0000-4000-8000-000000000002','38210000-0000-4000-8000-000000000001','Alice Unpublished Episode','draft','private/draft.mp3'),
 ('38230000-0000-4000-8000-000000000003','38210000-0000-4000-8000-000000000003','Bob Public Episode','published','private/bob.mp3');
insert into phase382.profiles values
 ('38220000-0000-4000-8000-000000000001','Alice',true,'alice@example.invalid'),
 ('38220000-0000-4000-8000-000000000002','Bob',false,'bob@example.invalid');

alter table phase382.podcasts enable row level security;
alter table phase382.episodes enable row level security;
alter table phase382.profiles enable row level security;

create policy podcast_public_or_owner on phase382.podcasts
 for select to anon, authenticated using (status='published' or creator_id=(select auth.uid()));
create policy podcast_creator_insert on phase382.podcasts
 for insert to authenticated with check (creator_id=(select auth.uid()));
create policy podcast_creator_update on phase382.podcasts
 for update to authenticated using (creator_id=(select auth.uid()))
 with check (creator_id=(select auth.uid()));
create policy episode_public_or_parent_owner on phase382.episodes
 for select to anon, authenticated using (
  status='published' or exists(select 1 from phase382.podcasts p
   where p.id=podcast_id and p.creator_id=(select auth.uid())));
create policy episode_creator_insert on phase382.episodes
 for insert to authenticated with check (exists(select 1 from phase382.podcasts p
  where p.id=podcast_id and p.creator_id=(select auth.uid())));
create policy episode_creator_update on phase382.episodes
 for update to authenticated using (exists(select 1 from phase382.podcasts p
  where p.id=podcast_id and p.creator_id=(select auth.uid())))
 with check (exists(select 1 from phase382.podcasts p
  where p.id=podcast_id and p.creator_id=(select auth.uid())));
create policy profile_public_or_self on phase382.profiles
 for select to anon, authenticated using (is_public or user_id=(select auth.uid()));
create policy profile_self_update on phase382.profiles
 for update to authenticated using (user_id=(select auth.uid()))
 with check (user_id=(select auth.uid()));

create view phase382.public_catalog with (security_invoker=true) as
 select id,title from phase382.podcasts where status='published';
create view phase382.public_episodes with (security_invoker=true) as
 select e.id,e.podcast_id,e.title from phase382.episodes e
 join phase382.podcasts p on p.id=e.podcast_id
 where e.status='published' and p.status='published';

revoke all on schema phase382 from public, anon, authenticated;
grant usage on schema phase382 to anon, authenticated;
grant select on phase382.podcasts,phase382.episodes,phase382.profiles,
 phase382.public_catalog,phase382.public_episodes to anon,authenticated;
grant insert,update on phase382.podcasts,phase382.episodes to authenticated;
grant update on phase382.profiles to authenticated;

set local role anon;
do $$
declare n integer;
begin
 select count(*) into n from phase382.public_catalog;
 if n<>2 then raise exception 'anonymous catalog should expose only two published shows; got %',n; end if;
 if exists(select 1 from phase382.public_catalog where title='Alice Draft Show') then
  raise exception 'anonymous user saw draft show'; end if;
 select count(*) into n from phase382.public_episodes;
 if n<>2 then raise exception 'anonymous episode catalog should expose two published episodes; got %',n; end if;
 if exists(select 1 from phase382.profiles where user_id='38220000-0000-4000-8000-000000000002') then
  raise exception 'anonymous user saw private profile'; end if;
 if not exists(select 1 from phase382.profiles where user_id='38220000-0000-4000-8000-000000000001') then
  raise exception 'anonymous user could not see public profile'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','38220000-0000-4000-8000-000000000001',true);
do $$
declare n integer; changed integer;
begin
 select count(*) into n from phase382.podcasts;
 if n<>3 then raise exception 'Alice should see her two shows and Bob published show, but not Bob draft; got %',n; end if;
 if not exists(select 1 from phase382.episodes where id='38230000-0000-4000-8000-000000000002') then
  raise exception 'creator cannot see own unpublished episode'; end if;
 if not exists(select 1 from phase382.podcasts where id='38210000-0000-4000-8000-000000000003') then
  raise exception 'Alice could not see Bob published public show'; end if;
 if exists(select 1 from phase382.podcasts where id='38210000-0000-4000-8000-000000000004') then
  raise exception 'Alice saw Bob private draft show'; end if;
 if exists(select 1 from information_schema.columns where table_schema='phase382'
  and table_name='public_catalog' and column_name='private_notes') then
  raise exception 'public catalog view exposed private production notes'; end if;
 if exists(select 1 from phase382.profiles where user_id='38220000-0000-4000-8000-000000000002') then
  raise exception 'Alice saw Bob private profile'; end if;
 update phase382.podcasts set title='Alice Updated' where id='38210000-0000-4000-8000-000000000001';
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Alice could not update own show'; end if;
 update phase382.podcasts set title='Unauthorized' where id='38210000-0000-4000-8000-000000000003';
 get diagnostics changed=row_count;
 if changed<>0 then raise exception 'Alice updated Bob show'; end if;
 begin
  insert into phase382.podcasts values ('38210000-0000-4000-8000-000000000004',
   '38220000-0000-4000-8000-000000000002','Forged ownership','draft','x');
  raise exception 'creator forged another owner on insert';
 exception when insufficient_privilege then null; end;
 begin
  update phase382.podcasts set creator_id='38220000-0000-4000-8000-000000000002'
   where id='38210000-0000-4000-8000-000000000001';
  raise exception 'creator transferred show ownership';
 exception when insufficient_privilege then null; end;
 update phase382.profiles set is_public=false where user_id='38220000-0000-4000-8000-000000000001';
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Alice could not update own profile privacy'; end if;
end $$;
reset role;
rollback;
