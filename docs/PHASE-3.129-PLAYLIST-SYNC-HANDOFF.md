# Phase 3.129 — Duplicate-Safe Playlist Queue Handoff

## Delivered

- `prototypes/playlist-sync-handoff.js` adapts playlist dependent operations into the existing persistent Listener Sync queue without changing its schema.
- Each handoff reloads the latest owner snapshot under the same per-account Web Lock used by sync flush, then restores the sync client before deduplication.
- Stable operation IDs deduplicate against both queued operations and the acknowledged ledger.
- Reusing an operation ID with a different queued payload is rejected rather than silently treated as success.
- Playlist IDs map to the sync queue's `collectionId` target; dependent operation type and payload are retained.
- Episode additions, removals, and reorders remain in the order they are handed off.
- The Phase 3.127 coordinator now records `enqueued=true` only after the handoff callback succeeds. A failed/locked handoff remains eligible for recovery.

## Crash recovery semantics

If the browser closes after the persistent sync queue commits an operation but before the playlist dependency snapshot records its handoff marker, recovery repeats the callback. The adapter reloads the sync snapshot and returns `already-queued` or `already-acknowledged` for the same operation ID, preventing duplicate insertion or resend. If a queued ID is reused with a different payload, handoff fails closed.

## Verification

Synthetic Deno tests cover first handoff persistence, crash/replay deduplication, payload mismatch rejection, acknowledged-ID suppression, ordering, and account/lock isolation. These tests use an in-memory store and fake lock adapter; they do not constitute a real browser or production Supabase integration test.

No production Listener Studio wiring, hosted Supabase changes, data migrations, paid resources, or production activation occurred.