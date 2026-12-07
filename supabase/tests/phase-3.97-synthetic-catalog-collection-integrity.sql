-- Phase 3.97 — synthetic show catalog and collection referential-integrity baseline.
-- CI-only fixture. It is NOT a production schema export and must never be applied
-- to a linked or hosted Supabase project.
\set ON_ERROR_STOP on
begin;
create schema phase397;
create or replace function auth.uid()
returns uuid language sql stable set search_path=pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table phase397.podcasts (
 id uuid primary key,
 creator_id uuid not null,
 title text not null check (length(btrim(title)) between 1 and 160),
 status text not null check (status in ('draft','published'))
);
create table phase397.episodes (
 id uuid primary key,
 podcast_id uuid not null references phase397.podcasts(id) on delete restrict,
 title text not null,
 status text not null check (status in ('draft','published'))
);
create table phase397.collections (
 id uuid primary key,
 owner_id uuid not null,
 name text not null check (length(btrim(name)) between 1 and 80)
);
create table phase397.collection_shows (
 collection_id uuid not null references phase397.collections(id) on delete cascade,
 show_id uuid not null references phase397.podcasts(id) on delete restrict,
 position integer not null check (position >= 0),
 primary key (collection_id,show_id),
 unique (collection_id,position) deferrable initially deferred
);
create index collection_shows_show_idx on phase397.collection_shows(show_id);

alter table phase397.podcasts enable row level security;
alter table phase397.episodes enable row level security;
alter table phase397.collections enable row level security;
alter table phase397.collection_shows enable row level security;

create policy podcasts_public_or_creator on phase397.podcasts
 for select to anon,authenticated
 using (status='published' or creator_id=(select auth.uid()));
create policy episodes_public_or_parent_creator on phase397.episodes
 for select to anon,authenticated using (
  status='published' and exists(
   select 1 from phase397.podcasts p where p.id=podcast_id and p.status='published'
  )
  or exists(
   select 1 from phase397.podcasts p where p.id=podcast_id and p.creator_id=(select auth.uid())
  )
);
create policy collections_owner_select on phase397.collections
 for select to authenticated using(owner_id=(select auth.uid()) and (select auth.uid()) is not null);
create policy collections_owner_insert on phase397.collections
 for insert to authenticated with check(owner_id=(select auth.uid()) and (select auth.uid()) is not null);
create policy collection_shows_owner_select on phase397.collection_shows
 for select to authenticated using(exists(
  select 1 from phase397.collections c where c.id=collection_id and c.owner_id=(select auth.uid())
 ));
create policy collection_shows_owner_insert_published on phase397.collection_shows
 for insert to authenticated with check(
  exists(select 1 from phase397.collections c where c.id=collection_id and c.owner_id=(select auth.uid()))
  and exists(select 1 from phase397.podcasts p where p.id=show_id and p.status='published')
 );

revoke all on schema phase397 from public;
grant usage on schema phase397 to anon,authenticated;
grant select on phase397.podcasts,phase397.episodes to anon,authenticated;
grant select on phase397.collections,phase397.collection_shows to authenticated;
grant insert on phase397.collections,phase397.collection_shows to authenticated;

insert into phase397.podcasts(id,creator_id,title,status) values
 ('39710000-0000-4000-8000-000000000001','39720000-0000-4000-8000-000000000002','Bob Published Show','published'),
 ('39710000-0000-4000-8000-000000000002','39720000-0000-4000-8000-000000000002','Bob Draft Show','draft'),
 ('39710000-0000-4000-8000-000000000003','39720000-0000-4000-8000-000000000001','Alice Published Show','published');
insert into phase397.episodes(id,podcast_id,title,status) values
 ('39730000-0000-4000-8000-000000000001','39710000-0000-4000-8000-000000000001','Bob Public Episode','published'),
 ('39730000-0000-4000-8000-000000000002','39710000-0000-4000-8000-000000000001','Bob Draft Episode','draft'),
 ('39730000-0000-4000-8000-000000000003','39710000-0000-4000-8000-000000000002','Episode Under Draft Show','published');
insert into phase397.collections(id,owner_id,name) values
 ('39740000-0000-4000-8000-000000000001','39720000-0000-4000-8000-000000000001','Alice Favorites'),
 ('39740000-0000-4000-8000-000000000002','39720000-0000-4000-8000-000000000002','Bob Favorites');

-- Catalog integrity is enforced by actual relational constraints in this fixture.
do $$
begin
 if not exists(select 1 from pg_constraint where conrelid='phase397.collection_shows'::regclass
   and contype='f' and confrelid='phase397.podcasts'::regclass) then
  raise exception 'collection membership must reference the synthetic show catalog';
 end if;
 if not exists(select 1 from pg_constraint where conrelid='phase397.episodes'::regclass
   and contype='f' and confrelid='phase397.podcasts'::regclass) then
  raise exception 'episodes must reference the synthetic show catalog';
 end if;
end $$;

set local role anon;
do $$
declare n integer;
begin
 select count(*) into n from phase397.podcasts;
 if n<>2 then raise exception 'anonymous catalog expected two published shows, got %',n; end if;
 select count(*) into n from phase397.episodes;
 if n<>1 then raise exception 'anonymous episode catalog expected one published episode under a published show, got %',n; end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','39720000-0000-4000-8000-000000000001',true);
do $$
declare n integer;
begin
 select count(*) into n from phase397.collections;
 if n<>1 then raise exception 'Alice must only see her own collection'; end if;
 insert into phase397.collection_shows(collection_id,show_id,position)
 values('39740000-0000-4000-8000-000000000001','39710000-0000-4000-8000-000000000001',0);
 if not exists(select 1 from phase397.collection_shows where collection_id='39740000-0000-4000-8000-000000000001'
  and show_id='39710000-0000-4000-8000-000000000001') then
  raise exception 'Alice could not save Bob published show';
 end if;
 begin
  insert into phase397.collection_shows(collection_id,show_id,position)
  values('39740000-0000-4000-8000-000000000001','39710000-0000-4000-8000-000000000002',1);
  raise exception 'collection accepted a draft show';
 exception when insufficient_privilege then null; end;
 begin
  insert into phase397.collection_shows(collection_id,show_id,position)
  values('39740000-0000-4000-8000-000000000002','39710000-0000-4000-8000-000000000001',0);
  raise exception 'Alice wrote to Bob collection';
 exception when insufficient_privilege then null; end;
 begin
  insert into phase397.collection_shows(collection_id,show_id,position)
  values('39740000-0000-4000-8000-000000000001','39710000-0000-4000-8000-000000000001',0);
  raise exception 'duplicate show membership was accepted';
 exception when unique_violation then null; end;
end $$;
reset role;

-- Exercise the catalog FK as the disposable database owner, independently of RLS.
do $$
begin
 begin
  insert into phase397.collection_shows(collection_id,show_id,position)
  values('39740000-0000-4000-8000-000000000001','39710000-0000-4000-8000-000000000099',1);
  raise exception 'collection accepted a non-existent show id';
 exception when foreign_key_violation then null; end;
end $$;

-- Verify the parent/child catalog relation is restrictive rather than orphaning episodes.
do $$
begin
 begin
  delete from phase397.podcasts where id='39710000-0000-4000-8000-000000000001';
  raise exception 'show with an episode or saved membership was deleted';
 exception when foreign_key_violation then null; end;
end $$;
rollback;
