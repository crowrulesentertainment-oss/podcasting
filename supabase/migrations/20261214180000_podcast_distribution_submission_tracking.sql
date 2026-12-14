create table if not exists public.podcast_distribution_submissions (
  id uuid primary key default gen_random_uuid(),
  podcast_id uuid not null references public.podcasts(id) on delete cascade,
  directory text not null check (directory in ('apple_podcasts','spotify','amazon_music','iheart','tunein','pandora','deezer','podcast_index','listen_notes')),
  status text not null default 'not_started' check (status in ('not_started','ready','submitted','pending_review','listed','rejected','needs_action')),
  listing_url text,
  provider_reference text,
  submitted_at timestamptz,
  last_checked_at timestamptz,
  notes text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (podcast_id, directory)
);
alter table public.podcast_distribution_submissions enable row level security;
drop policy if exists "Creators read own podcast distribution submissions" on public.podcast_distribution_submissions;
create policy "Creators read own podcast distribution submissions" on public.podcast_distribution_submissions for select to authenticated using (private.can_manage_podcast(podcast_id));
drop policy if exists "Creators create own podcast distribution submissions" on public.podcast_distribution_submissions;
create policy "Creators create own podcast distribution submissions" on public.podcast_distribution_submissions for insert to authenticated with check (private.can_manage_podcast(podcast_id) and (updated_by is null or updated_by = (select auth.uid())));
drop policy if exists "Creators update own podcast distribution submissions" on public.podcast_distribution_submissions;
create policy "Creators update own podcast distribution submissions" on public.podcast_distribution_submissions for update to authenticated using (private.can_manage_podcast(podcast_id)) with check (private.can_manage_podcast(podcast_id) and (updated_by is null or updated_by = (select auth.uid())));
grant select, insert, update on public.podcast_distribution_submissions to authenticated;
create index if not exists podcast_distribution_submissions_podcast_idx on public.podcast_distribution_submissions(podcast_id);
