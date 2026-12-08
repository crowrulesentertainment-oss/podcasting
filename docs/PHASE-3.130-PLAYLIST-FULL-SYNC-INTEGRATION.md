# Phase 3.130 — Full episode-playlist sync integration prototype

## Scope
Composes the previously isolated playlist dependency coordinator, persistent Listener Sync queue, and duplicate-safe handoff into one explicit-sync workflow. Storage, adapters, locks, and connectivity are injected. This is a synthetic prototype only.

## Flow
1. Restore the authenticated owner's generic sync snapshot and playlist dependency snapshot.
2. Persist a playlist creation intent with a stable operation ID.
3. Persist dependent episode operations as blocked until the server acknowledges creation with its canonical playlist UUID.
4. Handoff each released operation to the persistent sync queue under the existing account-scoped lock. Stable IDs deduplicate replay.
5. A user-invoked Sync checks connectivity, completes playlist creation if needed, then flushes the generic queue. No automatic flush is introduced.

## Safety behavior
- Account mismatch and un-restored queue access fail closed.
- Offline blocks all sends; returning online does not automatically sync.
- Retryable creation preserves its operation ID; permanent creation failure keeps dependents blocked.
- Handoff remains idempotent across crash/reload windows through the generic queue's queued/acknowledged ledger.
- Existing queue conflict and retry-quarantine behavior remains authoritative.
- Lock acquisition order remains playlist-dependency lock followed by listener-sync lock; no reverse acquisition is introduced.

## Verification and limitations
- Deno tests use synthetic IDs, injected stores, fake locks, and fake adapters.
- These tests do not emulate real IndexedDB/Web Locks, run a browser, call Supabase, or validate live Listener Studio behavior.
- Manual browser reload/offline/two-tab checks remain outstanding.
- No production Listener Studio, hosted Supabase schema, grants, policies, data, or activation changed.
