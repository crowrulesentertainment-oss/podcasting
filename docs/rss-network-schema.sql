-- External RSS podcast network schema (applied to Supabase project cevylpnoexugwgygvtgu)
create table if not exists public.rss_submissions (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 feed_url text not null, normalized_feed_url text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','needs_changes','withdrawn')),
 show_title text, show_description text, artwork_url text, author_name text, author_email text, website_url text,
 category text, language text, explicit_content boolean not null default false, feed_preview jsonb not null default '{}'::jsonb,
 podcast_id uuid references public.podcasts(id) on delete set null, ownership_confirmed boolean not null default false,
 rights_confirmed boolean not null default false, admin_notes text, reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(normalized_feed_url)
);
create table if not exists public.rss_feed_sources (
 id uuid primary key default gen_random_uuid(), podcast_id uuid not null unique references public.podcasts(id) on delete cascade,
 submission_id uuid references public.rss_submissions(id) on delete set null,
 owner_user_id uuid not null references auth.users(id) on delete cascade, feed_url text not null,
 feed_etag text, feed_last_modified text, last_synced_at timestamptz, next_sync_at timestamptz not null default now(),
 last_sync_status text not null default 'pending' check(last_sync_status in ('pending','success','warning','error','paused')),
 last_sync_error text, consecutive_failures integer not null default 0, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.rss_imported_episodes (
 id uuid primary key default gen_random_uuid(), feed_source_id uuid not null references public.rss_feed_sources(id) on delete cascade,
 podcast_episode_id uuid not null references public.podcast_episodes(id) on delete cascade, guid text not null,
 source_url text, last_seen_at timestamptz not null default now(), created_at timestamptz not null default now(),
 unique(feed_source_id,guid), unique(podcast_episode_id)
);
create table if not exists public.rss_sync_logs (
 id uuid primary key default gen_random_uuid(), feed_source_id uuid not null references public.rss_feed_sources(id) on delete cascade,
 status text not null check(status in ('success','warning','error')), episodes_seen integer not null default 0,
 episodes_added integer not null default 0, episodes_updated integer not null default 0, message text, created_at timestamptz not null default now()
);
create table if not exists public.rss_cron_tokens (
 id boolean primary key default true check(id=true), token text not null, active boolean not null default true,
 updated_at timestamptz not null default now()
);
-- RLS is enabled on every exposed RSS table. Writes are performed only by the authenticated Edge Function.
alter table public.rss_submissions enable row level security;
alter table public.rss_feed_sources enable row level security;
alter table public.rss_imported_episodes enable row level security;
alter table public.rss_sync_logs enable row level security;
alter table public.rss_cron_tokens enable row level security;
revoke all on public.rss_cron_tokens from anon,authenticated;
grant select on public.rss_cron_tokens to service_role;

-- Row-level policies: users can only see their own submissions and feed connections;
-- network administrators can review all submissions, sources and synchronization history.
create policy "Creators can read own RSS submissions" on public.rss_submissions for select to authenticated using (user_id=(select auth.uid()));
create policy "Podcast admins can read RSS submissions" on public.rss_submissions for select to authenticated using (exists(select 1 from public.cr_admins a where a.user_id=(select auth.uid()) and a.is_active=true and lower(a.role) in ('admin','owner','super_admin')));
create policy "Creators can read own RSS sources" on public.rss_feed_sources for select to authenticated using (owner_user_id=(select auth.uid()));
create policy "Podcast admins can read RSS sources" on public.rss_feed_sources for select to authenticated using (exists(select 1 from public.cr_admins a where a.user_id=(select auth.uid()) and a.is_active=true and lower(a.role) in ('admin','owner','super_admin')));
create policy "Podcast admins can read RSS sync logs" on public.rss_sync_logs for select to authenticated using (exists(select 1 from public.cr_admins a where a.user_id=(select auth.uid()) and a.is_active=true and lower(a.role) in ('admin','owner','super_admin')));
grant select on public.rss_submissions,public.rss_feed_sources,public.rss_sync_logs to authenticated;
create index if not exists rss_submissions_user_created_idx on public.rss_submissions(user_id,created_at desc);
create index if not exists rss_submissions_status_created_idx on public.rss_submissions(status,created_at desc);
create index if not exists rss_sources_due_idx on public.rss_feed_sources(is_active,next_sync_at);
create index if not exists rss_sync_logs_source_created_idx on public.rss_sync_logs(feed_source_id,created_at desc);
-- pg_cron runs podcast-rss-network cron-sync every 30 minutes via pg_net.
-- The internal token is stored in rss_cron_tokens and is never exposed to browser clients.


-- Guest submissions (no CrowRules auth.users account or membership required).
alter table public.rss_submissions alter column user_id drop not null;
alter table public.rss_submissions add column if not exists submitter_name text;
alter table public.rss_submissions add column if not exists submitter_email text;
alter table public.rss_submissions add column if not exists email_verified_at timestamptz;
alter table public.rss_submissions add column if not exists guest_verify_token_hash text;
alter table public.rss_submissions add column if not exists guest_verify_expires_at timestamptz;
alter table public.rss_submissions drop constraint if exists rss_submissions_status_check;
alter table public.rss_submissions add constraint rss_submissions_status_check check(status in ('pending_verification','pending','approved','rejected','needs_changes','withdrawn'));
alter table public.rss_feed_sources alter column owner_user_id drop not null;
alter table public.rss_feed_sources add column if not exists owner_email text;
alter table public.rss_feed_sources add column if not exists owner_name text;
create index if not exists rss_submissions_guest_email_created_idx on public.rss_submissions(lower(submitter_email),created_at desc) where user_id is null;
create index if not exists rss_submissions_guest_verification_idx on public.rss_submissions(guest_verify_token_hash) where guest_verify_token_hash is not null;

-- Edge Function secrets required for guest verification and guest review notifications:
-- RESEND_API_KEY = a Resend API key with sending access.
-- RSS_VERIFICATION_FROM = a verified sender, e.g. "CrowRules Podcasting <podcasting@your-verified-domain>".
-- Keep both values in Supabase Edge Function secrets; never put them in the website or GitHub.
