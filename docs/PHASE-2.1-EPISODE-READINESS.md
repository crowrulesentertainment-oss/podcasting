# Phase 2.1 — Creator Media & Episode Readiness

**Status:** Read-only readiness checklist implemented.
**Branch:** `podcasting-2027`
**Supabase project:** `cevylpnoexugwgygvtgu`
**Production SQL / Storage / Auth changes:** none

## What changed

Creator Studio now evaluates each episode against a small, transparent publishing-readiness checklist:

- Episode title present
- Episode description present
- Artwork present on the episode or inherited from the podcast artwork
- A release date, scheduled date, or publication date present
- A Creator Studio media asset linked
- The linked private media asset is processed and marked `ready`

The checklist is informational only. It does not publish, schedule, update, upload, delete, or change any row.

## Media details

The private media list now displays owner-visible metadata:
- Asset type
- Processing status and progress
- MIME type
- Duration
- File size
- Creation and attachment timestamps

The code never selects or displays bucket IDs, storage paths, original filenames, checksums, thumbnails paths, signed URLs, or processing error text.

Episode-linked asset lookups use the episode's `media_asset_id` and additionally filter by the authenticated user's `owner_id`. This respects the existing owner-only `cr_creator_media_assets_62` RLS policy. If an episode references an asset that the current user does not own or cannot see, the UI says that the linked private record is not visible under this account's permissions; it does not mislabel the asset as nonexistent.

The asset list is limited to the 30 most recently created owner-visible assets. Linked-asset lookups are separately resolved by ID so an older linked asset is not incorrectly treated as missing just because it falls outside that recent list.

## Database verification

Read-only schema inspection confirmed:
- `podcast_episodes.media_asset_id` references `cr_creator_media_assets_62.id`.
- Asset metadata columns used by the UI exist: `mime_type`, `duration_seconds`, `size_bytes`, `processing_status`, `processing_progress`, `attached_at`, and `created_at`.
- `cr_creator_media_assets_62` has an owner-only RLS policy requiring `auth.uid() = owner_id` for access.
- `podcast_episodes` has authenticated creator/manager SELECT policy paths using `private.can_manage_podcast(podcast_id)`.

A project-wide aggregate snapshot at implementation time reported:
- 25 episode rows total
- 24 published, free, active episodes
- 4 episodes with no description
- 5 episodes with neither episode-level artwork nor thumbnail
- 1 episode linked to a Creator Studio media asset
- 1 episode without scheduled, release, or publication date
- 1 Creator Studio media asset row, status `ready`

These counts are database-wide aggregates, not a claim about the current browser user's RLS-visible workspace. Podcast-level artwork can satisfy the UI's artwork check even when episode-level artwork is blank.

## Scope and limitations

- No production database changes, policy changes, Storage operations, or Edge Function deployments were made.
- The checklist does not inspect external audio URLs or private playback URLs. A linked Creator Studio asset and its processing state are shown separately from external media.
- A linked asset is considered processed only when the owner-visible asset row has `processing_status = 'ready'`.
- This does not yet validate audio encoding, RSS enclosure generation, transcript quality, artwork dimensions, licensing, premium entitlements, or actual playback.
- Real authenticated browser verification is still required before enabling editing or publishing actions.

## Next: Phase 2.2 — Episode Detail & Production Workflow

Recommended next work:
1. Expand each episode into a detail view with metadata, show notes, tags, chapters, and release information.
2. Add a production-stage timeline using the existing episode status fields.
3. Show explicit readiness reasons and separate blocking requirements from optional improvements.
4. Add draft-only editing controls only after column grants, RLS update policies, and field-level constraints have been audited.
5. Keep publish, schedule, delete, upload, and premium-access actions disabled until end-to-end tests are complete.
