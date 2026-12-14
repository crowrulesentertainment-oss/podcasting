-- Creator-controlled, per-show podcast directory distribution.
-- Default is OFF. No external submission is authorized until the creator records consent.
create table if not exists public.podcast_distribution_settings (
  podcast_id uuid primary key references public.podcasts(id) on delete cascade,
  distribution_enabled boolean not null default false,
  selected_directories text[] not null default '{}'::text[],
  directory_listing_urls jsonb not null default '{}'::jsonb,
  consent_version text,
  consented_at timestamptz,
  consented_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint podcast_distribution_directories_allowed
    check (selected_directories <@ array[
      'apple_podcasts','spotify','amazon_music','iheart','tunein',
      'pandora','deezer','podcast_index','listen_notes'
    ]::text[]),
  constraint podcast_distribution_listing_urls_object
    check (jsonb_typeof(directory_listing_urls) = 'object'),
  constraint podcast_distribution_requires_consent
    check (
      distribution_enabled = false
      or (
        cardinality(selected_directories) > 0
        and consent_version is not null
        and consented_at is not null
        and consented_by is not null
      )
    )
);

alter table public.podcast_distribution_settings enable row level security;
grant select, insert, update on public.podcast_distribution_settings to authenticated;

drop policy if exists podcast_distribution_owner_select on public.podcast_distribution_settings;
create policy podcast_distribution_owner_select
on public.podcast_distribution_settings for select
to authenticated
using (private.can_manage_podcast(podcast_id));

drop policy if exists podcast_distribution_owner_insert on public.podcast_distribution_settings;
create policy podcast_distribution_owner_insert
on public.podcast_distribution_settings for insert
to authenticated
with check (private.can_manage_podcast(podcast_id));

drop policy if exists podcast_distribution_owner_update on public.podcast_distribution_settings;
create policy podcast_distribution_owner_update
on public.podcast_distribution_settings for update
to authenticated
using (private.can_manage_podcast(podcast_id))
with check (
  private.can_manage_podcast(podcast_id)
  and (distribution_enabled = false or consented_by = (select auth.uid()))
);

comment on table public.podcast_distribution_settings is
  'Per-show creator-controlled external podcast directory opt-in. Disabled by default; no directory submissions are authorized without recorded creator consent.';
