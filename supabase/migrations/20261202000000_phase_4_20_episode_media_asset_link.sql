-- Phase 4.20: connect podcast episodes to private Creator Studio media assets.
-- Nullable relationship preserves all existing episodes and leaves their current audio URLs untouched.
alter table public.podcast_episodes
  add column if not exists media_asset_id uuid
  references public.cr_creator_media_assets_62(id)
  on delete set null;

create index if not exists podcast_episodes_media_asset_id_idx
  on public.podcast_episodes(media_asset_id);
