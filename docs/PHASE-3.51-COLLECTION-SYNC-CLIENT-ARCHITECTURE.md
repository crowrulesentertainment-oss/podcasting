# Phase 3.51 — Collection Sync Client Architecture

## Deliverable

A pure, in-memory client coordinator contract is implemented in `prototypes/collection-sync-client.js`. It defines the boundary between Listener Studio's local-first model and a future authenticated remote adapter. It is deliberately not imported by production pages.

## Client lifecycle

1. Listener Studio remains the immediate local working copy; existing account-scoped storage keys are unchanged.
2. The application confirms the current Supabase Auth user before constructing a sync coordinator.
3. Local mutations are represented as immutable operations with a stable operation ID, owner ID, collection ID, operation type, base revision, and payload.
4. The queue is account-scoped. Duplicate operation IDs are ignored; operations for another owner are rejected.
5. A future adapter receives one operation and the confirmed Auth user ID. The adapter must enforce ownership on the server; client owner fields are not authorization.
6. Only an acknowledgement echoing the exact operation ID removes an item from the queue.
7. A stale revision is returned as a conflict and retained for the Phase 3.50 review flow.
8. Retryable failures remain queued with bounded exponential retry metadata. Scheduling/backoff execution is owned by the host application; this contract creates no timers.
9. Sign-out or account mismatch pauses flushing. Account switching quarantines the previous account's pending queue; it is never rebound to a new user.

## Adapter response contract

- `{ status: "acknowledged", operationId, revision }` — exact operation ID acknowledgement; remove from pending queue.
- `{ status: "conflict", snapshot }` — retain operation in conflicted state and pass the server snapshot to review.
- `{ status: "retryable", reason }` or a thrown transient error — retain with bounded retry metadata.
- Any other response — retain as failed for inspection; never treat it as success.

## Security and production boundary

- The prototype uses no Supabase client, Auth SDK, network, browser storage, timers, or live collection data.
- The configured owner ID is a client-side partition only. Remote authorization must be independently enforced by RLS and server-side checks in the future.
- No schema, migration, RLS, grants, Data API exposure, secrets, worker, production page, or navigation changed.
- Do not enable automatic sync until dedicated server tables and policies, operation idempotency, revision-checked atomic writes, tombstones, two-account privacy tests, offline recovery, backup/rollback, and explicit rollout approval are complete.

## Automated tests

`supabase/tests/phase-3.51-collection-sync-client.test.ts` checks idempotent enqueue, exact acknowledgements, bounded retries, stale-revision conflict retention, account mismatch, account-switch isolation, and rejection of mismatched acknowledgements.
