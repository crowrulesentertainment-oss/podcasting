# Phase 2.0 — Creator Studio Read-Only Integration

**Status:** Frontend read-only integration committed; live browser session verification remains pending.
**Branch:** `podcasting-2027`
**Supabase project:** `cevylpnoexugwgygvtgu`
**Production SQL / Storage / Auth changes:** none

## What is implemented

### Authenticated workspace

`creator-studio.html` now loads `assets/js/creator-workspace.js` and `assets/css/creator-workspace.css`.

The page:
- Calls `supabase.auth.getUser()` to verify the current user with Supabase Auth.
- Shows a sign-in prompt when there is no authenticated user.
- Queries `podcast_creators` for the current user's own memberships only.
- Uses the resulting podcast IDs to load shows and their episodes.
- Displays the show title, category, description, status, slug, creation date, episode count, episode status, production stage, access level, and scheduling/publication dates.
- Loads the signed-in user's own rows from `cr_creator_media_assets_62` and displays only asset type, processing status, progress, and creation date.

### RLS is the authorization boundary

The workspace does not send a user ID as an authorization claim from page state; it uses the ID returned by the authenticated Supabase user and relies on existing RLS policies for every table request.

Live policy inspection confirmed:
- `podcast_creators` SELECT permits the member's own membership rows and rows for podcasts they can manage.
- `podcasts` has authenticated SELECT policy paths for published shows, the current creator's shows, podcast managers, and admins.
- `podcast_episodes` has creator/manager SELECT and admin SELECT policy paths.
- `cr_creator_media_assets_62` has an owner policy requiring `auth.uid() = owner_id` for all operations.
- RLS is enabled on all four tables.

### Data minimization

The Creator Studio browser code deliberately does not select:
- Podcast author email or social links
- Episode audio/video URLs
- Media storage bucket IDs or object paths
- Private signed URLs or service-role credentials
- Processing error text, checksums, or original file names

Private media status is metadata only. The page does not download or play private media.

## Live schema and inventory verification

Read-only inspection confirmed the exact table and column names used by the implementation. The live database currently has:
- 4 creator membership rows, all with role `owner`
- 1 creator media asset row, with processing status `ready`

This is an aggregate inventory, not a test of the current browser user's RLS-visible records.

## Deliberately disabled

This phase is strictly read-only. There are no active controls for:
- Create or edit shows
- Create, edit, upload, schedule, publish, unpublish, or delete episodes
- Upload, replace, or delete media
- Create signed URLs or play private assets
- Change RSS feed settings or distribution destinations
- Invite/remove collaborators or change their roles

## Validation and limitations

- The requested database columns exist in the live schema.
- The required tables have RLS enabled and authenticated SELECT grants.
- The owner-only media policy was inspected.
- The page's selectors use explicit field lists; no `select('*')` is used.
- No database migration or policy change was made.
- A real signed-in browser session test is still required to confirm the visible rows for the account and the login redirect behavior. The connected database inspection cannot impersonate the browser user's JWT.

## Next: Phase 2.1 — Creator Media & Episode Readiness

Recommended next work:
1. Add an episode detail drawer that displays safe metadata and readiness checks.
2. Resolve each episode's attached media asset by `media_asset_id` only inside the authorized Creator Studio context, without displaying bucket paths.
3. Display asset processing readiness, duration, MIME type, and attachment state using owner/manager-authorized rows.
4. Add a disabled publishing checklist that validates title, description, artwork, audio, free/premium setting, and release date.
5. Keep actual uploads, updates, publishing, scheduling, deletion, and premium entitlement changes disabled until write-policy and playback authorization tests are complete.
