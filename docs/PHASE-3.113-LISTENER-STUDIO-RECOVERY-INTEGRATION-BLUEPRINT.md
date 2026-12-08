# Phase 3.113 — Listener Studio Recovery Center Integration Blueprint

## Purpose

Define the production integration sequence for the Phase 3.112 recovery center without changing production Listener Studio code or enabling sync. This is an implementation blueprint, not an activation.

## Current production boundary

The production Listener Studio currently loads catalog, profile, follow, history, playback progress, and playlist data directly through `assets/js/listener-studio.js`. Several personal listener features remain in account-keyed browser localStorage. Playlist and collection mutations still use direct Supabase writes.

The queue, IndexedDB persistence, auth orchestrator, Supabase adapter bridge, runtime composition, conflict resolver, and recovery-center UI/model are currently prototype modules. They are not instantiated by production Listener Studio.

## Integration architecture

```text
Supabase Auth session
       |
       v
Listener Sync Runtime
  - subscribes before initial session read
  - serializes account transitions
  - validates active owner on enqueue and flush
       |
       +----> per-account IndexedDB store
       |        - queue snapshot only
       |        - no access tokens
       |        - Web Locks required
       |
       v
Persistent ordered sync queue
       |
       v
Queue-to-Supabase adapter bridge
       |
       v
Existing user-scoped collection repository
       |
       v
Supabase RPC / RLS / idempotency contract
```

The Recovery Center is a read/review surface over the active account's persisted queue and an explicitly fetched, owner-scoped server snapshot. It must not own a second queue or send repository calls itself.

## Integration work packages

### 1. Establish the canonical collection repository contract

- Identify the actual production playlist/collection tables, RPCs, revision fields, ownership constraints, and idempotency storage from verified migrations and live catalog evidence before wiring.
- Do not infer production schema from the synthetic Phase 3.97/3.98 tests.
- Adapt the real repository to the queue bridge contract `applyOperation({ principalId, accessToken, request })`.
- Validate every server response shape, operation ID, revision, collection owner, and deleted state.
- Keep all writes user-scoped through the user's current session and RLS. Never use a service-role key in browser code.
- Preserve the exact operation ID on acknowledgements; retry the same operation ID after ambiguous network outcomes.

### 2. Resolve direct-write overlap before enabling queue mutations

- Inventory every existing playlist create, rename, delete, add, remove, reorder, and membership mutation in `assets/js/listener-studio.js`.
- Move each mutation behind one repository interface before routing it through the queue.
- Do not allow direct Supabase writes and queued writes to mutate the same collection concurrently.
- Read paths may remain direct initially, provided refresh/reconciliation is consistent after an acknowledged queue operation.
- Define which existing localStorage features remain local-only. Do not silently migrate saved episodes, notes, preferences, or playback state into the collection queue.

### 3. Wire authentication lifecycle

- Subscribe to Supabase Auth changes before resolving the initial session.
- On a verified sign-in, create or reuse only that user's queue, restore its snapshot, and surface recovery-required states without deleting the original snapshot.
- On token refresh for the same user, retain the queue and acquire a fresh token only when sending.
- On sign-out or account switch, stop new enqueues, pause in-flight queue processing, persist the prior account queue, then detach the old account view.
- Reject stale callbacks and any queue operation whose owner does not match the active session.
- Never persist access tokens, refresh tokens, or session objects in IndexedDB, exports, logs, or UI state.

### 4. Make persistence and multi-tab safety mandatory

- Use the per-account IndexedDB store and schema upgrade handling already prototyped.
- Require Web Locks before any queue flush; fail closed where Web Locks are unavailable.
- Persist enqueue before presenting the mutation as safely queued.
- Persist conflict-resolution queue replacement before any replacement operation can be sent.
- Handle quota, transaction abort, blocked upgrade, version change, corrupt snapshot, and storage-unavailable errors as explicit recovery states.
- Keep the original recovery snapshot until a user confirms a supported action and the persistent store confirms the corresponding write/removal.

### 5. Recovery Center behavior

The integrated Recovery Center should expose:

- Pending, interrupted-send, conflicted, and failed counts.
- Safe operation summaries with identifiers, action names, revision numbers, and allow-listed reason codes only.
- Current server collection revision/deleted status when a fresh, owner-scoped read succeeds.
- Redacted export that excludes account identifiers, credentials, free-form errors, private notes, raw conflict objects, and arbitrary payload fields.
- Conflict actions using the existing explicit choices: keep server, keep local, or merge memberships.
- Review-required outcomes for rename/delete conflicts and unsupported operation types.
- Explicit discard confirmation. A confirmation plan is not proof of deletion; the UI must wait for the persistent store result.
- Accessible announcements for loading, offline, recovery-required, conflict, failed, account mismatch, storage error, and completed actions.

No automatic retry, automatic conflict choice, or automatic discard is permitted. A retry must preserve the original operation ID for the same idempotent operation; a rebased replacement must use a fresh operation ID.

### 6. Keep the UI honest

- Distinguish “saved locally”, “waiting to sync”, “sending”, “synced”, “needs review”, and “failed”.
- Do not announce success merely because an operation entered the local queue.
- If the server cannot be reached, do not label a local snapshot as the current server state.
- A server comparison must show its fetch time and revision, and become stale after any new server mutation or account transition.
- Exports are troubleshooting summaries, not complete restorable backups.

## Recommended implementation order

1. Schema/repository verification and direct-write inventory.
2. Repository adapter integration tests against the verified contract.
3. Production auth lifecycle wiring behind a disabled feature flag.
4. IndexedDB persistence and multi-tab browser tests.
5. Replace direct mutation paths with one queue-backed mutation interface; no dual writes.
6. Recovery Center read-only integration and redacted export.
7. Conflict decision integration with durable local persistence.
8. Explicit user-triggered sync, end-to-end browser tests, accessibility and privacy review.
9. Separate production activation decision after all gates pass.

## Release gates

Production activation remains blocked until all of the following are evidenced:

- Verified production schema, RPC signatures, grants, RLS, and ownership constraints.
- Verified operation idempotency and revision conflict semantics.
- No duplicate direct-write path for queued collections.
- Automated tests for account switching, sign-out, token refresh, stale callbacks, interrupted sends, retries, conflicts, deleted collections, and storage failures.
- Real browser tests in supported desktop and mobile browsers, including two-tab contention and reload recovery.
- Accessibility review of keyboard operation, focus management, live announcements, and destructive confirmation.
- Privacy review of IndexedDB contents, export fields, error redaction, and data retention.
- A rollback plan and explicit approval to enable the feature.

## Explicit non-goals for this phase

- No changes to `assets/js/listener-studio.js` or `assets/js/app-shell.js`.
- No production Supabase migrations, RPCs, policy changes, or data migration.
- No production queue instantiation or feature-flag activation.
- No automatic network requests, retries, or destructive recovery.
- No claim that synthetic tests prove live schema, RLS, grants, or production behavior.

## Phase 3.113 completion definition

The blueprint is complete when the integration boundaries, order of work, safety invariants, and release gates are documented and reviewed. Implementation and activation are separate future milestones.
