-- DRAFT ROLLBACK — use only if the corresponding draft migration was applied.
-- Restores the prior anonymous grants and prior public episode row predicate.
-- This deliberately restores the broad privileges that the migration removes.

begin;

-- Remove the explicit column grants created by the draft migration.
revoke select (
  id, slug, title, category, description,
  image_url, thumbnail_url, is_featured, sort_order, is_active
) on table public.shows from anon;

revoke select (
  id, slug, name, display_name, role, discipline, bio,
  avatar_url, is_featured, sort_order, profile_url, is_active
) on table public.creators from anon;

revoke select (
  id, slug, title, category, description, artwork_url,
  website_url, author_name, language, copyright,
  explicit_content, show_format, is_featured,
  published_at, updated_at, status
) on table public.podcasts from anon;

revoke select (
  id, podcast_id, slug, title, description,
  published_at, release_date, duration_seconds,
  thumbnail_url, artwork_url, episode_number, season_number,
  show_notes, transcript, chapters, is_explicit, tags,
  status, is_published, is_active, access_level
) on table public.podcast_episodes from anon;

revoke select (
  id, display_name, username, avatar_url, bio, is_creator
) on table public.podcasting_profiles from anon;

-- Restore observed pre-migration table privileges exactly.
grant select on table public.shows to anon;
grant maintain, references, select, trigger, truncate on table public.creators to anon;
grant maintain, references, select, trigger, truncate on table public.podcasts to anon;
grant maintain, references, select, trigger, truncate on table public.podcast_episodes to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update
  on table public.podcasting_profiles to anon;

drop policy if exists podcast_episode_public_read on public.podcast_episodes;
create policy podcast_episode_public_read
on public.podcast_episodes
for select
to anon, authenticated
using (
  status = 'published'
  and exists (
    select 1
    from public.podcasts p
    where p.id = podcast_episodes.podcast_id
      and p.status = 'published'
  )
);

commit;
