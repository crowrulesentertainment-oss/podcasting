# Phase 3.124 — Episode Playlist Sync Architecture

**Decision: DESIGN APPROVED FOR SYNTHETIC IMPLEMENTATION ONLY. Production remains NO-GO.**

This phase defines the synchronization domain for the existing Listener Studio playlist feature. It deliberately does not deploy a database schema or change production browser behavior.

## 1. Canonical domain

The synchronized aggregate is an **episode playlist**:

- Parent: one row in `cr_podcast_playlists_v5`.
- Membership: ordered episode rows in `cr_podcast_playlist_items_v5`.
- Membership identity: `episode_id` UUID, never a show/catalog ID.
- Parent metadata: `name`, nullable `description`, and `is_public`.
- Ownership: the authenticated user who owns the parent playlist.
- Order: the complete ordered sequence of episode IDs.

The existing `podcasts.id` identifies a show; `podcast_episodes.id` identifies an episode. A playlist item always refers to an episode. The browser's existing playback queue remains a separate transient playback concept.

## 2. Operation envelope

Every queued operation must carry:

- `protocol`: explicit version, initially `episode-playlist-sync/v1`.
- `operation_id`: client-generated UUID used as the idempotency key.
- `playlist_id`: UUID for existing-playlist operations; absent only for create.
- `expected_revision`: server revision observed when the user formed the intent.
- `action`: one of the allowlisted actions below.
- `payload`: action-specific fields only.

The authenticated identity is derived from the Supabase Auth principal at request time. The client must not supply an authoritative owner ID. Access tokens are never stored in IndexedDB or operation payloads.

### Supported actions

| Action | Payload | Required semantics |
|---|---|---|
| `playlist.create` | `name`, `description`, `is_public` | Create an owner-scoped playlist once; return canonical playlist UUID and revision |
| `playlist.update` | `name`, `description`, `is_public` | Allowlist metadata fields; apply all supplied fields atomically |
| `episode.add` | `episode_id` | Add one episode; duplicate membership has a documented idempotent outcome |
| `episode.remove` | `episode_id` | Remove one membership; a missing membership has a documented idempotent outcome |
| `episode.reorder` | `ordered_episode_ids` | Replace the entire order atomically; reject duplicates, omissions, foreign playlist items, and stale revision |
| `playlist.delete` | empty object | Delete only the caller-owned playlist and its memberships in one transaction |

Create is a queue dependency: later operations targeting its returned playlist ID must remain blocked until the create acknowledgement supplies that canonical ID. A failed or conflicted create must not leak dependent writes into another playlist.

## 3. Revision and transaction rules

1. Each playlist has a monotonically increasing server revision in the future server contract.
2. A successful mutation increments the revision exactly once.
3. The server checks owner, expected revision, and operation idempotency inside one transaction.
4. An exact replay of an acknowledged operation returns the original acknowledgement without applying the mutation again.
5. Reusing an operation ID with a different canonical payload is a permanent idempotency-key mismatch.
6. A stale revision returns a normalized conflict with a safe server snapshot; it does not partially apply the request.
7. Reorder validates the full requested episode list against the playlist's current membership, then updates every position and the revision atomically. No per-item network loop is permitted.
8. Delete creates a tombstone/revision outcome in the sync contract so delayed operations cannot recreate or mutate a deleted playlist.
9. An unknown acknowledgement, revision, or response shape fails closed. Raw SQL errors and private row contents are not surfaced to the UI.

Revision state, operation ledger, tombstones, and RPC are **design requirements only**. Their production existence has not been established. They must be designed as a reviewed schema/API contract before implementation.

## 4. Validation and authorization

The future server operation must:

- Run as `SECURITY INVOKER`; do not use a privileged function to bypass RLS.
- Require an authenticated principal and derive ownership from `auth.uid()`.
- Verify the playlist belongs to that principal for every child operation; never trust a supplied playlist ID by itself.
- Validate UUIDs, action-specific payload keys, payload size, and bounded list length.
- Validate episode IDs against the correct episode relation, not `podcasts.id`.
- Preserve the product's existing episode availability rules; do not invent a public-read or unpublished-episode policy.
- Keep private playlist reads private and preserve current public/private visibility behavior.
- Use least-privilege function/table grants and explicitly review Data API exposed-schema settings.
- Recheck existing v5 playlist `anon` DML grants separately. The previous audit observed excess grants; this phase does not change them.

## 5. Queue ordering, recovery, and multi-device behavior

- Preserve strict per-playlist operation order; unrelated playlists may be independent.
- Persist operation IDs and payloads before any send attempt.
- Restore interrupted sends with the same operation ID.
- Never auto-flush on reconnect; require explicit creator action.
- Use the existing Web Locks gate so only one same-origin tab sends at a time.
- Bind the queue to the active authenticated user. On sign-out or account switch, pause and retain the prior user's queue; never send it as the next user.
- Do not persist access/refresh tokens.
- On conflict, quarantine the affected playlist's later operations until a creator reviews the latest server snapshot.
- Safe add/remove rebases may be proposed only when intent is unambiguous. Reorder, metadata update, and delete require explicit review when their base revision is stale.
- Export is redacted; discard requires a separate explicit confirmation.

## 6. Cutover and duplicate-write prevention

The current production Listener Studio uses direct Supabase mutations. The future queue must become the **single write owner** for a migrated action.

A cutover must be action-scoped and atomic at the UI boundary:

1. Deploy and verify the server contract first.
2. Ship the queue adapter and UI behind a default-OFF feature gate.
3. For each migrated action, route the user intent to exactly one writer.
4. Disable the matching direct PostgREST write before enabling queue ownership.
5. Never send the same intent through both paths, and never fall back to a second writer after an ambiguous timeout.
6. Keep a rollback plan that stops new queued writes without deleting pending local operations; reconcile them before returning ownership to the legacy writer.
7. Obtain explicit approval before production schema, grant, policy, function, or UI activation changes.

Until all gates pass, production Listener Studio stays on the current direct-write implementation. The show-collection prototype remains separate and is not imported by production Listener Studio.

## 7. Required synthetic implementation and acceptance tests

Before any production proposal:

- Disposable PostgreSQL tests for every action, ownership, RLS, malformed payloads, and rollback.
- Concurrent reorder vs add/remove and two-device stale-revision races.
- Exact idempotent replay and operation-ID payload mismatch.
- Create dependency, delete tombstone, delayed operation after delete.
- Complete reorder validation: duplicate, missing, foreign, and reordered IDs.
- Account switch, sign-out, interrupted request, IndexedDB reload, Web Locks contention, offline hold, explicit retry.
- UI tests proving each migrated action has exactly one write owner.
- Screen-reader announcements and keyboard-accessible conflict resolution.
- Fresh read-only production verification of columns, types, FKs, unique constraints, cascades, RLS, grants, RPC privileges, and exposed schemas.

## 8. Explicit non-actions

- No edits to `assets/js/listener-studio.js`, `listener-studio.html`, CSS, or production browser bundles.
- No production SQL, migrations, DDL, grants, policies, RPCs, Edge Functions, secrets, or settings changes.
- No writes to hosted Supabase and no staging project/resource provisioning.
- No production feature flag activation, dual-write, migration, or rollout.
- No changes to existing playlist rows or local creator data.

## Phase decision

**Episode-playlist operation model:** defined.  
**Atomic reorder and idempotency semantics:** defined.  
**Production implementation:** not authorized and not ready.  
**Next:** implement a disposable PostgreSQL episode-playlist transaction fixture and adversarial tests; do not reuse the show-collection SQL fixture as the production contract.
