# Phase 2.2 — Podcast Distribution Center

## Implemented
- Added a Distribution Center to the authenticated Creator Studio.
- Reviews the selected show's stored metadata and HTTPS URL readiness.
- Checks for a published episode and at least one published episode with an HTTPS audio URL.
- Reads existing per-directory status records for creator-managed podcasts.
- Supports creator-managed status updates for Apple Podcasts, Spotify, Amazon Music, YouTube Music, Pocket Casts, Overcast, and CrowRules.
- Tracks submission/claim URL, public listing URL, notes, and last update using the existing `podcast_distribution_status` table.
- Displays existing distribution events from `podcast_distribution_events` where available.
- All directory status reads and writes use the existing authenticated Supabase client and RLS policies requiring a `podcast_creators` membership with `can_manage = true`.

## Existing database contract verified
- `podcast_distribution_status` has a unique key on `(podcast_id, platform)`.
- Existing allowed statuses: `not_submitted`, `preparing`, `submitted`, `listed`, `needs_attention`, `rejected`.
- Existing status table RLS includes owner SELECT, INSERT, and UPDATE policies based on `podcast_creators.user_id = auth.uid()` and `can_manage = true`.
- `podcast_distribution_events` is readable by podcast managers under its existing RLS policy.
- The separate `cr_podcast_feeds_64` / `cr_podcast_distribution_64` feed project is owner-scoped to `auth.uid()` and has a different project ownership model. It is intentionally not joined to podcast creator memberships or shown as if it belongs to the same show.

## Important limitations
- Directory statuses are manual creator-maintained tracking records; they do not mean a directory has independently verified a listing.
- No Apple, Spotify, Amazon, YouTube, Pocket Casts, or Overcast API connection or submission is performed.
- The readiness checklist checks database metadata and HTTPS URL shape only. It does not fetch or parse RSS XML, test HTTP response, verify artwork dimensions, inspect enclosure reachability, or validate directory acceptance.
- The status table stores one current status per show/platform; the activity panel displays existing event records only and does not fabricate history.
- The distribution UI does not edit `podcasts.rss_url`, publish episodes, alter feeds, or connect OAuth accounts.

## Security and verification
- No database schema, rows, grants, RLS policies, Storage objects, Edge Functions, OAuth tokens, or production settings were changed by this phase.
- No service-role key or third-party secret is used in browser code.
- Root countdown `index.html` remains unchanged.
- Source files were fetched from GitHub `main` after update. Browser E2E and authenticated multi-creator permission tests remain pending.
