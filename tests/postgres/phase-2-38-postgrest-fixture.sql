-- Phase 2.38: disposable PostgREST HTTP fixture. Never run against production.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role authenticator login noinherit password 'candidate-only-password';
grant anon, authenticated to authenticator;
create schema auth;
create function auth.uid() returns uuid language sql stable as $function$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$function$;
grant usage on schema public, auth to anon, authenticated, authenticator;
grant execute on function auth.uid() to authenticated;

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
 youtube_processing_status text, youtube_upload_status text, youtube_approval_status text,
 owner_id uuid
);
create table public.podcasting_profiles (
 id uuid primary key, display_name text, username text, avatar_url text, bio text, is_creator boolean,
 private_email text
);
alter table public.podcasts enable row level security;
alter table public.podcast_episodes enable row level security;
alter table public.podcasting_profiles enable row level security;
create policy podcast_public_read on public.podcasts for select to anon, authenticated using (status='published');
create policy podcast_episode_public_read on public.podcast_episodes for select to anon, authenticated
 using (status='published' and exists(select 1 from public.podcasts p where p.id=podcast_episodes.podcast_id and p.status='published'));
create policy podcast_episode_creator_read on public.podcast_episodes for select to authenticated
 using (owner_id=auth.uid());
create policy profile_public_read on public.podcasting_profiles for select to anon, authenticated using (true);

grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.shows to anon;
grant maintain, references, select, trigger, truncate on public.creators, public.podcasts, public.podcast_episodes to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on public.podcasting_profiles to anon;

insert into public.podcasts(id,title,status,author_email,social_links)
values
 ('00000000-0000-0000-0000-000000000001','Published catalog','published','secret@example.test','{"social":"private"}'),
 ('00000000-0000-0000-0000-000000000002','Draft parent','draft','draft@example.test','{}');
insert into public.podcast_episodes(id,podcast_id,title,status,is_published,is_active,access_level,audio_url,production_stage,youtube_processing_status,owner_id)
values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','Public free episode','published',true,true,'free','https://private.invalid/public.mp3','mix','pending','10000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','Premium episode','published',true,true,'premium','https://private.invalid/premium.mp3','mix','pending','10000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000001','Owner draft','draft',false,true,'free','https://private.invalid/draft.mp3','edit','pending','10000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000001','Other creator draft','draft',false,true,'free','https://private.invalid/other.mp3','edit','pending','20000000-0000-0000-0000-000000000002');

\ir ../../supabase/drafts/20261203_public_catalog_hardening.sql
