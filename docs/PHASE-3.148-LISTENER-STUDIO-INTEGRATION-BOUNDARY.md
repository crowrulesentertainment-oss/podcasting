# Phase 3.148 — Listener Studio Episode-Playlist Integration Boundary

**Decision: architecture and contract prototype only. Production remains NO-GO.** Source was re-read from `assets/js/listener-studio.js` on `main` at the start of this phase. The six current playlist write paths are still present; this phase does not alter them.

## 1. Verified current write inventory

| # | Listener action | Source location | Current write and behavior |
|---|---|---|---|
| 1 | Add/save an episode to a playlist | `playlistAddControl`, around line 201 | Reads the greatest existing `position`, then `upsert`s `{playlist_id, episode_id, position}` on `playlist_id,episode_id`. |
| 2 | Reorder playlist episodes | `persistPlaylistOrder`, around line 381 | Loops through the complete visible order and performs one `upsert` per item. The DOM is reordered before persistence; on failure, the UI reports the error and rerenders from server state. |
| 3 | Delete a playlist | `renderPlaylists`, around line 403 | Confirmation dialog, then deletes `cr_podcast_playlists_v5` filtered by playlist ID and `user.id`; refreshes after success. Child cleanup depends on database behavior and must be verified before a new server contract assumes cascade. |
| 4 | Edit playlist metadata and visibility | `renderPlaylists`, around line 412 | Updates name, description, `is_public`, and `updated_at`, filtered by playlist ID and `user.id`; selects the updated row and refreshes. |
| 5 | Remove an episode from a playlist | `renderPlaylists`, around line 428 | Deletes the membership filtered by playlist ID and episode ID; rerenders after success. |
| 6 | Create a private playlist | `data-playlist-form` submit handler, around line 846 | Inserts `user_id`, name, nullable description, and `is_public:false`; resets the form and refreshes after success. |

The playlist parent is `cr_podcast_playlists_v5`; membership is `cr_podcast_playlist_items_v5`. Membership keys use `episode_id`, not a show ID. The parent contract includes name, description, visibility, timestamps, and owner. Playlist loading sorts membership by ascending position. Existing create/add/update/remove/delete paths are direct PostgREST calls. Reorder is a series of independent writes, not one atomic transaction.

## 2. Auth and data contract observations

- The source filters reads and writes using the active `user.id`; the playlist header refresh selects the current user's playlists. The create path supplies `user.id` as `user_id`.
- This is the current client behavior, **not proof** that all deployed RLS, grants, constraints, cascades, or server authorization are correct. Those require a fresh read-only schema/security verification before release.
- The authenticated principal for a future sync request must be derived from the verified Supabase Auth session/JWT at the server. A client-supplied `owner_id` or `user_id` must never authorize access.
- Keep the browser token ephemeral: obtain it from the current session at send time; never place it in IndexedDB, queue records, support bundles, audit logs, or operation payloads.
- Parent IDs and episode IDs are UUIDs. New playlist IDs must be generated and returned canonically by the server; dependent operations remain blocked until that acknowledgement is validated.

## 3. Mapping to the six sync actions

| Existing UI action | Sync action | Payload |
|---|---|---|
| Create private playlist | `playlist.create` | `name, description, is_public` |
| Edit details / visibility | `playlist.update` | `name, description, is_public` |
| Add episode | `episode.add` | `episode_id` |
| Remove episode | `episode.remove` | `episode_id` |
| Reorder episodes | `episode.reorder` | Complete `ordered_episode_ids` list |
| Delete playlist | `playlist.delete` | Empty object |

Every existing-playlist operation carries `playlist_id` and `expected_revision`. Every operation carries a stable UUID `operation_id` (the idempotency key) and protocol version `episode-playlist-sync/v1`. Create carries neither playlist ID nor expected revision.

## 4. Adapter boundary prototype

New file: `prototypes/episode-playlist-sync-boundary.js`.

- `buildEpisodePlaylistOperation(input)` validates the six action payloads, rejects unknown fields, enforces UUIDs, limits reorder length to 500, and rejects duplicate episode IDs.
- `sendEpisodePlaylistOperation({operation,expectedUserId,getSession,invoke})` obtains the current authenticated session, checks that a user and access token exist, and verifies the active user still matches the owner UUID associated with the queued operation. An account switch is blocked before transport. The token is passed ephemerally and no owner ID is included in the operation payload.
- Only a matching `acknowledged` or complete `conflict` response is accepted. Create acknowledgements must contain the canonical playlist UUID. Unknown/mismatched responses fail closed.
- The transport is called exactly once. Network uncertainty propagates; there is no automatic retry and no fallback to a second writer.

This is a pure contract prototype, not a deployed RPC client. The eventual server endpoint must atomically derive owner from the JWT, enforce ownership/RLS, check expected revision, reserve/check idempotency key, validate episode membership, and apply the mutation in one transaction. Reorder must validate the complete set and update all positions/revision atomically. Rate limits, payload bounds, least-privilege grants, and normalized error/conflict schemas must be defined server-side.

## 5. Safe data flow and cutover

1. UI event creates one validated operation intent.
2. Persist the operation and stable ID locally before any network attempt.
3. At explicit user-triggered sync, revalidate current session/account, acquire the existing per-account Web Lock, and pass the current access token only to the adapter transport.
4. Server derives owner from JWT, verifies ownership and expected revision, enforces idempotency, and commits all effects atomically.
5. Client validates the exact operation acknowledgement, canonical playlist ID/revision, then releases dependent queued operations.
6. A conflict quarantines later operations for that playlist until review. Unknown response or timeout remains **outcome unknown**; do not retry with a new operation ID and do not invoke the legacy writer.
7. On rollback, stop new queue sends but retain pending/unknown operations. Reconcile each operation against authoritative server state before restoring legacy write ownership. Never delete pending local work as a rollback shortcut.

**Feature gate:** default OFF. While OFF, the current Listener Studio direct-write implementation remains the sole writer. When a future action-scoped cutover is separately approved, disable that action's direct write path before enabling the queue path. No dual-write and no silent fallback. Each action migrates independently only after its server and UI release gates pass.

## 6. Required server and release gates

- Verified JWT identity and server-side ownership; caller owner fields ignored/rejected.
- Atomic expected-revision comparison and increment.
- Durable idempotency ledger: exact replay returns original acknowledgement; same key/different payload is rejected.
- Canonical server-generated playlist UUID for create; tombstone/delete semantics for delayed operations.
- Complete episode validation and atomic reorder; no client per-item write loop.
- Explicit rate limits, bounded payloads, strict action allowlists, and normalized non-sensitive errors.
- Disposable PostgreSQL concurrency, RLS/ownership, rollback, replay, malformed-input, and delete-race tests.
- Fresh production read-only verification of FKs/cascade, unique constraints, RLS, grants, exposed schema, and RPC execution privileges.
- Manual cross-browser tests for offline/reload/two tabs/account switch/conflict/quota; accessibility and screen-reader checks.
- Separate explicit approval for any production SQL, migration, RPC, grants/policies, feature activation, or cutover.

## 7. Explicit non-actions

- No changes to `assets/js/listener-studio.js`, `listener-studio.html`, CSS, or production runtime.
- No production Supabase requests, SQL, DDL, migrations, RPCs, grants, policies, or settings changes.
- No writes to production data, no dual writes, no endpoint calls, no feature activation.
- No paid resources or infrastructure.

## Phase decision

**Six live write paths:** re-verified and mapped.  
**Adapter boundary:** implemented as a pure, tested contract prototype.  
**Production integration:** NO-GO; server contract and release gates remain outstanding.  
**Manual browser validation:** still outstanding; CI contract tests do not replace real browser execution.
