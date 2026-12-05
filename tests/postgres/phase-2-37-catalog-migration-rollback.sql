-- Phase 2.37: execute the existing Phase 1.8 catalog migration and rollback
-- against a schema-shaped, disposable PostgreSQL 17 database only.
\set ON_ERROR_STOP on

create role anon nologin;
create role authenticated nologin;
create schema private;
grant usage on schema public to anon, authenticated;

create table public.shows (
 id uuid primary key, slug text, title text, category text, description text,
 image_url text, thumbnail_url text, is_featured boolean, sort_order integer, is_active boolean,
 internal_notes text
);
create table public.creators (
 id uuid primary key, slug text, name text, display_name text, role text, discipline text, bio text,
 avatar_url text, is_featured boolean, sort_order integer, profile_url text, is_active boolean,
 member_id uuid, creator_code text, internal_notes text
);
create table public.podcasts (
 id uuid primary key, slug text, title text, category text, description text, artwork_url text,
 website_url text, author_name text, language text, copyright text, explicit_content boolean,
 show_format text, is_featured boolean, published_at timestamptz, updated_at timestamptz,
 status text, author_email text, social_links jsonb, production_status text, help_needed text,
 sports_focus text, rss_locked boolean, creator_id uuid
);
create table public.podcast_episodes (
 id uuid primary key, podcast_id uuid not null references public.podcasts(id),
 slug text, title text, description text, published_at timestamptz, release_date date,
 duration_seconds integer, thumbnail_url text, artwork_url text, episode_number integer,
 season_number integer, show_notes text, transcript text, chapters jsonb, is_explicit boolean,
 tags text[], status text, is_published boolean, is_active boolean, access_level text,
 audio_url text, video_url text, media_asset_id uuid, production_stage text,
 youtube_processing_status text, youtube_upload_status text, youtube_approval_status text
);
create table public.podcasting_profiles (
 id uuid primary key, display_name text, username text, avatar_url text, bio text, is_creator boolean,
 private_email text
);

alter table public.podcasts enable row level security;
alter table public.podcast_episodes enable row level security;
create policy podcast_public_read on public.podcasts for select to anon, authenticated
 using (status='published');
create policy podcast_episode_public_read on public.podcast_episodes for select to anon, authenticated
 using (status='published' and exists(select 1 from public.podcasts p where p.id=podcast_episodes.podcast_id and p.status='published'));
create policy podcast_episode_creator_read on public.podcast_episodes for select to authenticated using (false);

-- Deliberately broad pre-migration ACLs, including PG17 MAINTAIN and DML grants.
grant select on public.shows to anon;
grant maintain, references, select, trigger, truncate on public.creators, public.podcasts, public.podcast_episodes to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on public.podcasting_profiles to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

insert into public.podcasts(id,title,status,author_email,social_links)
values
 ('00000000-0000-0000-0000-000000000001','Published','published','private@example.test','{"x":"private"}'),
 ('00000000-0000-0000-0000-000000000002','Unpublished','draft','private@example.test','{}');
insert into public.podcast_episodes(id,podcast_id,title,status,is_published,is_active,access_level,audio_url,production_stage,youtube_processing_status)
values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','Free public','published',true,true,'free','https://private.test/a.mp3','mix','pending'),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','Premium','published',true,true,'premium','https://private.test/b.mp3','mix','pending'),
 ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000001','Inactive','published',true,false,'free','https://private.test/c.mp3','mix','pending'),
 ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000001','Not published','published',false,true,'free','https://private.test/d.mp3','mix','pending'),
 ('00000000-0000-0000-0000-000000000015','00000000-0000-0000-0000-000000000002','Hidden parent','published',true,true,'free','https://private.test/e.mp3','mix','pending');

-- Exact ACL and policy snapshots must match after rollback.
create temporary table phase237_acl_before as
select 'table'::text as kind,c.relname as object_name,''::text as column_name,(select coalesce(array_agg(x::text order by x::text)::text,'{}') from unnest(c.relacl) x) as acl
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('shows','creators','podcasts','podcast_episodes','podcasting_profiles')
union all
select 'column',c.relname,a.attname,(select coalesce(array_agg(x::text order by x::text)::text,'{}') from unnest(a.attacl) x)
from pg_class c join pg_namespace n on n.oid=c.relnamespace
join pg_attribute a on a.attrelid=c.oid
where n.nspname='public' and c.relname in ('shows','creators','podcasts','podcast_episodes','podcasting_profiles')
and a.attnum>0 and not a.attisdropped;
create temporary table phase237_policy_before as
select tablename,policyname,roles::text,cmd,coalesce(qual,'') as qual,coalesce(with_check,'') as with_check
from pg_policies where schemaname='public' and tablename in ('podcasts','podcast_episodes');

\ir ../../supabase/drafts/20261203_public_catalog_hardening.sql

do $$
declare r record;
begin
 if has_table_privilege('anon','public.podcasts','select') or has_table_privilege('anon','public.podcast_episodes','select') then
  raise exception 'anon retains whole-table SELECT';
 end if;
 if not has_column_privilege('anon','public.podcasts','title','select') then raise exception 'public podcast title denied'; end if;
 if not has_column_privilege('anon','public.podcast_episodes','title','select') then raise exception 'public episode title denied'; end if;
 if has_column_privilege('anon','public.podcasts','author_email','select') or has_column_privilege('anon','public.podcasts','social_links','select') then raise exception 'sensitive podcast column remains readable'; end if;
 if has_column_privilege('anon','public.podcast_episodes','audio_url','select')
 or has_column_privilege('anon','public.podcast_episodes','video_url','select')
 or has_column_privilege('anon','public.podcast_episodes','media_asset_id','select')
 or has_column_privilege('anon','public.podcast_episodes','production_stage','select')
 or has_column_privilege('anon','public.podcast_episodes','youtube_processing_status','select') then
  raise exception 'sensitive episode column remains readable';
 end if;
 if has_table_privilege('anon','public.podcasting_profiles','insert')
 or has_table_privilege('anon','public.podcasting_profiles','update')
 or has_table_privilege('anon','public.podcasting_profiles','delete') then raise exception 'anon profile DML remains'; end if;
 -- Enumerate every column on every hardened table: only allowlisted columns may be SELECTable.
 for r in
  select c.relname,a.attname,
   case
    when c.relname='shows' then a.attname=any(array['id','slug','title','category','description','image_url','thumbnail_url','is_featured','sort_order','is_active'])
    when c.relname='creators' then a.attname=any(array['id','slug','name','display_name','role','discipline','bio','avatar_url','is_featured','sort_order','profile_url','is_active'])
    when c.relname='podcasts' then a.attname=any(array['id','slug','title','category','description','artwork_url','website_url','author_name','language','copyright','explicit_content','show_format','is_featured','published_at','updated_at','status'])
    when c.relname='podcast_episodes' then a.attname=any(array['id','podcast_id','slug','title','description','published_at','release_date','duration_seconds','thumbnail_url','artwork_url','episode_number','season_number','show_notes','transcript','chapters','is_explicit','tags','status','is_published','is_active','access_level'])
    when c.relname='podcasting_profiles' then a.attname=any(array['id','display_name','username','avatar_url','bio','is_creator'])
   end as allowed
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  join pg_attribute a on a.attrelid=c.oid
  where n.nspname='public' and c.relname in ('shows','creators','podcasts','podcast_episodes','podcasting_profiles')
    and a.attnum>0 and not a.attisdropped
 loop
  if has_column_privilege('anon',format('public.%I',r.relname),r.attname,'select') is distinct from r.allowed then
   raise exception 'unexpected anon SELECT ACL on %.% (allowlisted=%)',r.relname,r.attname,r.allowed;
  end if;
 end loop;
end $$;

set role anon;
do $$ declare n integer; begin
 select count(id) into n from public.podcast_episodes;
 if n<>1 then raise exception 'expected only one public free/active/published episode, got %',n; end if;
end $$;
reset role;

-- Ensure the authenticated broad access and pre-existing creator policy survived migration.
do $$ begin
 if not has_table_privilege('authenticated','public.podcast_episodes','select') then raise exception 'authenticated table SELECT was changed'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and tablename='podcast_episodes' and policyname='podcast_episode_creator_read') then raise exception 'creator policy was removed'; end if;
end $$;

\ir ../../supabase/drafts/20261203_public_catalog_hardening.rollback.sql

create temporary table phase237_acl_after as
select 'table'::text as kind,c.relname as object_name,''::text as column_name,(select coalesce(array_agg(x::text order by x::text)::text,'{}') from unnest(c.relacl) x) as acl
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('shows','creators','podcasts','podcast_episodes','podcasting_profiles')
union all
select 'column',c.relname,a.attname,(select coalesce(array_agg(x::text order by x::text)::text,'{}') from unnest(a.attacl) x)
from pg_class c join pg_namespace n on n.oid=c.relnamespace
join pg_attribute a on a.attrelid=c.oid
where n.nspname='public' and c.relname in ('shows','creators','podcasts','podcast_episodes','podcasting_profiles')
and a.attnum>0 and not a.attisdropped;

create temporary table phase237_policy_after as
select tablename,policyname,roles::text,cmd,coalesce(qual,'') as qual,coalesce(with_check,'') as with_check
from pg_policies where schemaname='public' and tablename in ('podcasts','podcast_episodes');

do $$
begin
 if exists(select * from phase237_acl_before except select * from phase237_acl_after)
 or exists(select * from phase237_acl_after except select * from phase237_acl_before) then
  raise exception 'ACL snapshot differs after rollback';
 end if;
 if exists(select * from phase237_policy_before except select * from phase237_policy_after)
 or exists(select * from phase237_policy_after except select * from phase237_policy_before) then
  raise exception 'policy snapshot differs after rollback';
 end if;
end $$;

select 'PASS: Phase 1.8 migration, public ACL matrix, visibility policy, authenticated preservation, and rollback exercised on disposable PostgreSQL 17.' as result;
