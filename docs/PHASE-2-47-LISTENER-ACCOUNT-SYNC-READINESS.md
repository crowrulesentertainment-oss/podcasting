# Phase 2.47 — Listener Account Sync Readiness & Data Ownership Contract

## Objective

Prepare Listener Studio for optional cross-device account sync without changing production schema, disturbing local-first playback, or altering listener metrics.

## Production schema audit (read-only)

The connected production project was inspected through catalog metadata only. The following existing tables are available:

| Table | Relevant columns | Intended scope |
|---|---|---|
| `podcast_user_saved_episodes` | `id`, `user_id`, `episode_id`, `created_at` | Saved episode membership |
| `podcast_user_queue` | `id`, `user_id`, `episode_id`, `position`, `added_at` | Ordered listener queue |
| `podcast_playlists` | `id`, `user_id`, `name`, `description`, `is_public`, `created_at`, `updated_at` | User-owned playlists |
| `podcast_playlist_items` | `id`, `playlist_id`, `episode_id`, `position`, `added_at` | Playlist membership/order |
| `cr_listener_history_652` | `id`, `user_id`, `podcast_id`, `episode_id`, `seconds`, `completed`, `last_played_at` | Listening activity / analytics |

Observed RLS policies:
- Saved episodes: owner-only all operations, using `auth.uid() = user_id`.
- Queue: owner-only all operations, using `auth.uid() = user_id`.
- Playlists: owner-only management; public read for playlists marked public; collaborator read is also present.
- Playlist items: parent-playlist ownership or collaborator checks; public playlist item read is separately allowed.

The saved-episode and queue tables each have a unique constraint on `(user_id, episode_id)`. Playlist items have a unique constraint on `(playlist_id, episode_id)`.

## Non-negotiable behavior

1. Account sync is opt-in and off by default.
2. Anonymous visitors retain the current browser-local experience.
3. A signed-in user can continue using Listener Studio when the remote service is unavailable.
4. Sync operations must use the authenticated user's session and the existing publishable-key client. No service-role key, custom privileged RPC, or RLS bypass.
5. Sync only the user's saved episodes, queue, and playlists after their semantics and policies have been validated end-to-end.
6. Do not write to `cr_listener_history_652` in this phase. History may feed qualified-play, completion, ranking, or platform-wide listening metrics; its write semantics must be separately audited and approved.
7. Never select or persist raw episode `audio_url` values. Playback continues through `podcast-episode-playback`.
8. A remote failure must never erase the local library or block playback.
9. Sync must validate that every referenced episode is still public, active, and free before rendering or restoring it.
10. No production schema, RLS, Auth, Storage, Edge Function, or feature-flag changes are authorized by this readiness phase.

## Implementation sequence

- Add an explicit account-sync opt-in control and a visible sync state.
- Resolve the authenticated session through the shared Supabase client; respond to sign-in/sign-out changes.
- Reconcile saved episodes and queue with deterministic ordering and idempotent writes.
- Implement playlist ownership and membership sync only after testing parent-row RLS and collaborator behavior.
- Keep local data as the recovery source; do not perform destructive remote replacement during first-time linking.
- Add conflict handling for duplicate episode membership, stale catalog entries, offline writes, and account switching.
- Ensure sign-out stops remote operations and does not expose the previous account's remote state to the next account.
- Add mocked unit/browser coverage and disposable PostgreSQL/PostgREST tests for ownership boundaries.

## Release gates

- [ ] Opt-in is explicit and defaults off.
- [ ] Anonymous and offline flows remain fully functional.
- [ ] User A cannot read or mutate User B's saved episodes, queue, or playlists.
- [ ] Account switching never mixes local or remote state across users.
- [ ] Duplicate adds are idempotent and queue ordering is stable.
- [ ] Stale/private/paid/inactive episodes are filtered from the UI.
- [ ] No listening-history or ranking metric writes occur.
- [ ] All candidate tests pass in CI.
- [ ] Production changes remain separately gated by owner approval.

## Current status

Read-only schema, constraints, and RLS policy inspection completed. Frontend account sync is not yet implemented. Production remains untouched. This document is a contract and implementation checklist, not a deployment authorization.
