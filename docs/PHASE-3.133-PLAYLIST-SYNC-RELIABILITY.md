# Phase 3.133 — Playlist sync reliability hardening

## Changes
- Repeated dependent operation IDs are now idempotent only when owner, operation type, and payload match. Reusing an ID with a changed type or payload fails closed.
- Playlist creation acknowledgement no longer makes a dependent handoff permanently one-shot. Queued dependents whose handoff did not complete remain eligible for a later handoff attempt.
- An explicit Sync invokes the dependency coordinator even when playlist creation was already acknowledged, allowing interrupted handoffs to recover before the generic queue flush.
- The full-sync integration now exposes `retryPlaylistCreation` for explicit user-directed recovery from a permanent creation failure. It does not retry automatically.

## Regression tests
- Duplicate ID + identical operation is treated as an idempotent repeat.
- Duplicate ID + changed payload or type is rejected.
- A transient handoff failure after playlist creation is acknowledged is retried on a later explicit sync attempt.
- Permanent creation failure can be explicitly retried through the integration API; dependent operations remain blocked until acknowledgement.

## Safety and boundaries
- All tests use synthetic identifiers, injected stores, fake locks, and fake adapters.
- Retry remains user initiated; no background/automatic sync was added.
- No production Listener Studio wiring, Supabase schema, grants, policies, records, or activation changed.
- Manual browser and two-tab validation from Phase 3.131 remains outstanding.
