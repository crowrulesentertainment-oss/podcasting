# Phase 3.48 — Collection Sync Simulation and Conflict Testing

## Purpose

Exercise the proposed Phase 3.47 cross-device collection contract with a deterministic, in-memory simulator. This is a test harness, not a synchronization implementation.

## Simulated contract

- Each collection has an owner, monotonically increasing revision, ordered show IDs, and a deletion tombstone.
- Each queued operation carries a stable operation ID, owner ID, collection ID, and the revision observed by its device.
- Repeating an acknowledged operation ID is idempotent and does not increment the revision twice.
- Independent add/remove operations merge against the latest server snapshot. Duplicate additions are no-ops.
- Reorder replaces the full ordered list, so a stale revision or invalid membership/order is returned as a conflict rather than silently overwriting another device's changes.
- A deletion tombstone rejects delayed offline operations and prevents collection resurrection.
- A caller cannot mutate a collection owned by another account.
- A client may retry an interrupted batch using the same operation IDs and resume after its last acknowledged item.

## Test coverage

The Deno test suite simulates two devices, offline replay, duplicate delivery, simultaneous additions/removals, stale reorder conflicts, deleted collections, account isolation, and interrupted batch recovery.

## Explicit exclusions

- No production database tables, migrations, RLS policies, grants, or API exposure are created or changed.
- No Supabase network requests, production writes, browser storage changes, background sync, or listener-facing controls are introduced.
- The simulator does not claim to prove database transaction isolation or real browser/offline behavior. Those require a separately approved staging implementation and multi-account browser tests.

## Acceptance criteria

All deterministic in-memory tests pass; existing site/navigation and editorial-notification checks remain green; the disposable PostgreSQL integration job remains unchanged.
