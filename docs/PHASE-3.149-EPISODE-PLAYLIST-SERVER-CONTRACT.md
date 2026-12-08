# Phase 3.149 — Episode Playlist Server Contract

**Status: contract design and compatibility checks only. Production remains NO-GO.**

## 1. Purpose

Define the authenticated server transaction contract for Listener Studio's six episode-playlist actions. This document is the source of truth for the next disposable PostgreSQL implementation phase. It does not deploy an RPC, migration, Edge Function, schema, grant, or policy.

Membership always references an episode UUID (production podcast_episodes.id), never a show/catalog ID.

## 2. Canonical transport contract

Protocol: **episode-playlist-sync/v1**.

Every request includes protocol, stable client-generated UUID operation_id, allowlisted action, and exact action-specific payload. Existing-playlist requests additionally include canonical playlist_id and positive integer expected_revision (revision starts at 1). Create omits playlist_id and expected_revision; the server generates the UUID.

The client MUST NOT include owner_id or user_id as authorization fields. The server derives owner identity from the verified Supabase Auth JWT via auth.uid() and rejects unauthenticated requests before data access.

| Action | Exact payload keys | Validation |
|---|---|---|
| playlist.create | name, description, is_public | trimmed name 1–60 chars; description string/null ≤500 chars; visibility boolean |
| playlist.update | name, description, is_public | same validation; complete metadata replacement |
| episode.add | episode_id | UUID; episode exists and is published/eligible |
| episode.remove | episode_id | UUID |
| episode.reorder | ordered_episode_ids | complete array, ≤500 UUIDs, no duplicates; exact membership equality |
| playlist.delete | empty object | soft-delete/tombstone; no later mutation may revive it |

For update, all three metadata fields are required. This avoids ambiguous patch semantics and makes idempotency comparison deterministic.

## 3. Canonical response envelope

All response field names are snake_case, matching the Phase 3.148 browser adapter.

Acknowledgement fields: protocol, operation_id, status="acknowledged", positive revision, playlist_id. For create, playlist_id is server-generated; otherwise it is the requested canonical ID. Exact replay returns the original stored acknowledgement.

Conflict fields: protocol, operation_id, status="conflict", current revision, server_snapshot. Snapshot includes playlist_id, name, description, is_public, and ordered_episode_ids. Conflict is returned only after owner authorization; it does not mutate state or consume the success ledger. Do not silently retry stale intent.

Stable error codes: unauthenticated, forbidden_or_not_found, invalid_request, idempotency_key_reused, playlist_deleted, episode_unavailable, rate_limited, internal_error. Never disclose whether another user's private playlist exists.

## 4. Transaction and concurrency rules

Every accepted mutation is one database transaction:

1. Verify JWT principal; derive owner only from auth.uid().
2. Validate protocol, action, UUIDs, exact payload keys, size bounds, and request limits.
3. Serialize the idempotency key within owner scope.
4. Look up (owner_id, operation_id). Exact canonical request match returns the original response; different request returns idempotency_key_reused.
5. For existing playlist operations, lock the owner-scoped playlist row and reject missing/deleted/non-owned rows without disclosing cross-owner existence.
6. Compare expected_revision with current positive revision. If stale, return an authorized conflict snapshot without applying changes.
7. Validate episode eligibility and action semantics.
8. Apply all affected rows, increment revision exactly once for a state-changing accepted operation, and write the idempotency response in the same transaction.
9. Commit and return the stored acknowledgement.

Any exception rolls back playlist rows, positions, revision, and idempotency ledger together. A client timeout after commit is resolved by replaying the exact same operation ID and request.

### Atomic reorder

Reorder is a single transaction, never a per-item network loop. Lock playlist and compare revision; verify unique UUIDs; verify submitted set equals current membership exactly (no missing, extra, foreign, or duplicate IDs); update all positions atomically using a deferrable unique constraint or safe temporary offset; increment revision once; store acknowledgement atomically.

### Add/remove

Reject unpublished, deleted, or ineligible episodes. Enforce 500-episode capacity while holding playlist lock. Add/remove and position compaction are transactional. A repeated membership add or removal of a nonmember should be a deterministic no-op: acknowledge without revision increment when state did not change. Exact operation replay never increments revision again. The next implementation must test this behavior.

### Delete/tombstone

Delete locks and revision-checks playlist, sets deleted_at (or equivalent tombstone), increments revision once, and stores acknowledgement. Deleted playlists are immediately inaccessible and cannot accept delayed writes. Exact delete replay returns original acknowledgement. Delayed add/update/reorder after deletion returns playlist_deleted. Retain tombstone and idempotency record long enough to resolve uncertain client outcomes.

## 5. Idempotency ledger

Recommended primary key: (owner_id, operation_id). Store owner, operation UUID, canonical request, final acknowledgement, nullable playlist UUID where needed, and created/expiry timestamps.

- Same owner/key and identical canonical request returns the original acknowledgement.
- Same owner/key with a different request is rejected.
- Different owners may use the same operation UUID independently.
- Concurrent duplicates serialize and produce one mutation.
- Ledger write and playlist mutation commit/rollback together.
- Retention exceeds maximum offline queue lifetime and supported recovery window; unresolved operations must not expire arbitrarily.

A hash may accelerate comparison but should not replace collision-safe canonical request comparison where practical.

## 6. Security, RLS, grants, and rate limiting

- Derive owner from verified JWT only; reject caller-supplied owner fields.
- Prefer SECURITY INVOKER RPCs with explicit least-privilege table grants and RLS. Any SECURITY DEFINER proposal requires separate security review, fixed search_path, restricted execute grants, and explicit justification.
- RLS protects playlists, memberships, and idempotency ledger rows.
- Enforce episode catalog visibility server-side; never trust client-supplied published flags.
- Revoke function execution from PUBLIC/anon; grant only to intended authenticated role.
- Limit schema exposure to required API objects.
- Bound payload size, reorder count, playlist size, request frequency, and concurrency. Rate-limit by authenticated principal and operation class with safe retry-after semantics.
- Never log tokens, private descriptions, full payloads, or sensitive account data.
- Return generic forbidden/not-found responses for cross-owner IDs.

## 7. Phase 3.148 compatibility correction

Phase 3.148 adapter expects snake_case operation_id, playlist_id, and server_snapshot. The Phase 3.125 SQL fixture currently returns camelCase operationId/playlistId and an episodes field. These are prototype-era fixture names, not the final contract. The next disposable implementation must return the canonical snake_case envelope and test it end-to-end.

The current adapter accepted expected_revision=0; this phase tightens it to a positive integer to match revision-1 creation. The adapter remains disconnected from production.

## 8. Disposable PostgreSQL acceptance matrix

| Area | Required adversarial test |
|---|---|
| Authentication | missing/invalid JWT rejected; caller owner field cannot impersonate |
| Ownership | owner A cannot read, mutate, delete, or obtain conflict snapshot for owner B |
| Revision | two concurrent mutations at same revision: exactly one succeeds; other receives conflict |
| Replay | exact replay creates one mutation and returns original acknowledgement |
| Key misuse | same owner/key with altered action, playlist, revision, or payload rejected |
| Cross-owner key | same operation UUID for two owners remains isolated |
| Create | server ID assigned; concurrent duplicate create yields one playlist and same ID |
| Add | unpublished/missing episode rejected; duplicate membership deterministic; capacity race bounded |
| Remove | membership and position compaction atomic; nonmember behavior tested |
| Reorder | duplicate, missing, foreign, extra, oversized IDs rejected; concurrent reorder vs add/remove conflicts safely |
| Update | exact keys and lengths; no partial metadata ambiguity |
| Delete | tombstone, exact replay, delayed mutation rejected, concurrent delete/write serialized |
| Atomicity | injected failure leaves no partial membership/position/revision/ledger changes |
| Rate limits | principal/action bounds enforced; retry-after safe and non-sensitive |
| Grants/RLS | anon denied; authenticated constrained by owner; function execution least privilege |

Concurrency tests use separate database connections/transactions against disposable PostgreSQL, not only sequential calls. Include injected transaction failure tests and inspect final rows.

## 9. Rollout gate

Feature flag defaults OFF. Existing Listener Studio direct mutation paths remain the only production writer. No dual-write and no silent fallback after unknown transport outcome. Contract and disposable tests pass before any production migration proposal. Fresh read-only production verification of columns, types, FK/cascade, unique constraints, RLS, grants, RPC privileges, and exposed schema is mandatory. Any production SQL, RPC, grants/policies, schema setting, feature activation, or cutover requires explicit user approval. Browser manual validation remains separate and outstanding.

## Phase decision

**Canonical contract:** defined.  
**Compatibility mismatch:** identified and adapter revision validation corrected.  
**Disposable implementation:** next phase, not yet built.  
**Production:** untouched and not authorized.
