-- DRAFT ONLY — NOT APPLIED TO THE CONNECTED SUPABASE PROJECT.
-- Keep this file under supabase/drafts/. Do not move into supabase/migrations/
-- until legacy public clients have been refactored and the role test matrix passes.
--
-- Purpose:
--   1) Replace broad anon table privileges with explicit public field allowlists.
--   2) Ensure anonymous episode visibility is published + active + free only.
--   3) Preserve authenticated creator/admin policies and server-side RSS/playback.
--
-- This migration intentionally does NOT change Storage buckets or policies.
-- Current episode audio URLs map to public buckets "crowrules-podcast-published"
-- and "podcasting"; the legacy "podcast-audio" bucket is handled separately.

begin;

-- Public editorial show catalog.
revoke all privileges on table public.shows from anon;
grant select (
  id, slug, title, category, description,
  image_url, thumbnail_url, is_featured, sort_order, is_active
) on table public.shows to anon;

-- Creator directory: public-facing fields only; no member_id or creator_code.
revoke all privileges on table public.creators from anon;
grant select (
  id, slug, name, display_name, role, discipline, bio,
  avatar_url, is_featured, sort_order, profile_url, is_active
) on table public.creators to anon;

-- Podcast directory: explicitly omit author_email, social_links, production_status,
-- help_needed, sports_focus, rss_locked, and other internal/owner-only fields.
revoke all privileges on table public.podcasts from anon;
grant select (
  id, slug, title, category, description, artwork_url,
  website_url, author_name, language, copyright,
  explicit_content, show_format, is_featured,
  published_at, updated_at, status
) on table public.podcasts to anon;

-- Public episode metadata: deliberately omit audio_url, video_url, media_asset_id,
-- production_stage, YouTube processing internals, and private storage paths.
-- Playback must go through podcast-episode-playback.
revoke all privileges on table public.podcast_episodes from anon;
grant select (
  id, podcast_id, slug, title, description,
  published_at, release_date, duration_seconds,
  thumbnail_url, artwork_url, episode_number, season_number,
  show_notes, transcript, chapters, is_explicit, tags,
  status, is_published, is_active, access_level
) on table public.podcast_episodes to anon;

-- Podcasting profiles are intentionally public-read today, but anonymous writes
-- are not supported by the RLS policy. Remove unnecessary anonymous DML and expose
-- only the public identity fields. Keep the existing public-read row policy.
revoke all privileges on table public.podcasting_profiles from anon;
grant select (
  id, display_name, username, avatar_url, bio, is_creator
) on table public.podcasting_profiles to anon;

-- Replace the current broad published-episode policy. This remains permissive
-- for public free episodes while creator/admin policies continue to grant their
-- existing owner/admin access independently.
drop policy if exists podcast_episode_public_read on public.podcast_episodes;
create policy podcast_episode_public_read
on public.podcast_episodes
for select
to anon, authenticated
using (
  status = 'published'
  and is_published is true
  and is_active is true
  and access_level = 'free'
  and exists (
    select 1
    from public.podcasts p
    where p.id = podcast_episodes.podcast_id
      and p.status = 'published'
  )
);

commit;
