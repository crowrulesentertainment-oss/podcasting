# Phase 1.9 — Frontend Compatibility & Safe Catalog Integration

**Status:** Shared-client bridge and live Discover catalog committed. Browser playback calls the existing resolver. Edge Function hardening remains a deployment gate.
**Branch:** `podcasting-2027`
**Supabase project:** `cevylpnoexugwgygvtgu`
**Production database changes:** none

## Implemented

### 1. One Supabase client, two module contracts

Updated `assets/js/supabase-client.js` to expose its existing module client as `window.crSupabase`. Legacy modules can use the expected global while new modules continue importing `supabase`. The bridge does not call `createClient` a second time and preserves Supabase's default Auth storage key/session behavior.

### 2. Discover is now connected to live public catalog data

Added:
- `assets/js/catalog.js`
- `assets/css/catalog.css`

Updated `discover.html` with:
- Live published show cards
- Search by show title, description, category, or host
- Category filter
- Latest free episodes
- Responsive artwork cards and episode rows
- Loading, empty, and error states

The public client uses explicit allowlisted projections only. It never selects:
- `author_email` or `social_links`
- `audio_url` or `video_url`
- `media_asset_id` or private storage paths
- `production_stage` or YouTube processing fields

The public episode query requires:
- Published parent show (through the already-filtered show ID list)
- `status = 'published'`
- `is_published = true`
- `is_active = true`
- `access_level = 'free'`

### 3. Playback uses the existing Edge Function

The episode Listen action invokes `podcast-episode-playback` through the shared Supabase client. The client does not construct Storage URLs, select `audio_url`, or request private object URLs itself. The existing persistent audio dock receives only the HTTPS URL returned by the function.

**Important server-side gate:** the deployed `podcast-episode-playback` v5 function currently checks `status = 'published'` and `is_published = true`, but does not check `is_active = true` in its own privileged database query. The catalog prevents inactive episodes from appearing in this page, and the current live data contains no published inactive episodes, but a caller could invoke the Edge Function directly with an episode ID. The function must be updated and deployed to check `is_active = true` and `access_level = 'free'` before this playback path is considered fully hardened. A deployment-ready patch note is stored at `supabase/drafts/podcast-episode-playback-hardening.md`. No Edge Function deployment was made in this phase.

## Live data validation

A read-only query using the same public visibility predicates returned:
- 4 published shows
- 24 published, active, free episodes belonging to those shows
- 0 rows violating the visibility predicates

This verifies the current database data fits the Discover query. It does not replace browser testing under the actual anonymous role or the future grant-restricted migration test.

## Compatibility notes

- `window.crSupabase` and ES module imports now point to the same client instance.
- Existing Auth users, session storage, RLS policies, Storage objects, RSS functions, and creator data were not changed.
- Creator Studio and Listener Studio remain shells; their private owner-scoped data flows have not been connected in this phase.
- The legacy full implementation has not been copied wholesale into the new branch.
- The catalog page is not yet safe to use as proof that the proposed column-grant migration can be applied. Run the role matrix and update legacy consumers first.

## Validation completed

- Confirmed all referenced new assets and page paths exist in the target branch.
- Confirmed the catalog projection omits direct media URLs, author email, private media IDs, and processing fields.
- Confirmed the live catalog predicates return the expected 4 shows and 24 episodes.
- Confirmed playback calls the existing Edge Function rather than public Storage URLs.
- No production SQL, Storage policy, Auth setting, or Edge Function deployment was changed.

## Next: Phase 2.0 — Creator Studio Read-Only Integration

Recommended next work:
1. Connect Creator Studio to authenticated `podcast_creators` memberships and creator-owned podcasts.
2. Display shows and episodes using owner-scoped queries only.
3. Add draft/scheduled/published status views without exposing private media fields to public pages.
4. Show private Creator Studio asset processing status from `cr_creator_media_assets_62` only to authorized managers.
5. Keep upload, publish, schedule, delete, and RSS controls disabled until the write-policy matrix is verified.
