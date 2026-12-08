# Phase 3.176 — IndexedDB Persistence Adapter

## Scope
Adds an isolated IndexedDB-backed implementation of the Phase 3.175 atomic queue-store contract. It stores the queue snapshot as one record and uses IndexedDB readwrite transaction serialization to coordinate independent adapters/tabs sharing the same origin and database.

## Guarantees and constraints
- Queue state is persisted before a transaction resolves.
- Adapter recreation reads the previously committed queue state.
- Concurrent readwrite transactions on the same object store serialize through the browser's IndexedDB transaction scheduler.
- Callback exceptions abort the transaction; invalid stored state fails closed.
- The callback must be synchronous. Awaiting inside an IndexedDB transaction risks browser auto-commit/transaction inactivity.
- Browser storage may be cleared, evicted, unavailable, or quota-limited. Errors are propagated; this adapter does not silently fall back to volatile storage.
- Account separation remains enforced by the Phase 3.175 queue API. Callers must verify the active Supabase identity before listing, claiming, retrying, or sending.

## Verification
Run: deno test supabase/tests/phase-3.176-indexeddb-persistence.test.ts

Tests use fake-indexeddb and synthetic identities. They cover persistence after adapter recreation, separate-adapter claim contention, account isolation, transaction rollback, async callback rejection, missing factory, and corrupt state.

## Not included
No Listener Studio import, live writer replacement, UI, service worker, background sync, account logout purge, production Supabase call, production schema change, or feature activation. fake-indexeddb tests are not real-browser/device validation.

## Next gates
Run cross-tab tests in supported browsers, validate quota/private-browsing behavior and browser storage eviction, define account logout retention/purge policy, and only then propose an isolated Listener Studio integration behind a disabled feature flag.
