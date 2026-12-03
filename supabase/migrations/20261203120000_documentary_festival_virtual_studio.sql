alter table public.podcast_documentary_festival_recordings
  add column if not exists storage_bucket text,
  add column if not exists storage_path text;
alter table public.podcast_documentary_festival_production_state
  add column if not exists brand_overlay jsonb not null default '{}'::jsonb,
  add column if not exists studio_layout jsonb not null default '{}'::jsonb;
alter table public.podcast_documentary_festival_recordings
  add constraint podcast_documentary_festival_recordings_storage_bucket_check
  check (storage_bucket is null or storage_bucket = 'crowrules-podcast-studio');
alter table public.podcast_documentary_festival_recordings
  add constraint podcast_documentary_festival_recordings_storage_path_check
  check (storage_path is null or (length(storage_path) between 1 and 1000 and storage_path !~ '(^/|\.\.|//)'));
comment on column public.podcast_documentary_festival_recordings.storage_path is 'Private Supabase Storage object path for uploaded festival recordings; storage_bucket identifies the private bucket.';
comment on column public.podcast_documentary_festival_production_state.brand_overlay is 'Director-configured broadcast branding and sponsor overlay settings.';
comment on column public.podcast_documentary_festival_production_state.studio_layout is 'Saved virtual studio scene layout metadata.';
