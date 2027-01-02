-- Optional podcast-directory audio copy. The original episode media remains in audio_url.
alter table public.podcast_episodes
  add column if not exists rss_audio_url text;

comment on column public.podcast_episodes.rss_audio_url is
  'Optional separate MP3/M4A URL used for podcast RSS distribution; audio_url remains the original episode media URL.';
