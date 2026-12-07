# Phase 3.55 — Remote Sync Repository Adapter and End-to-End Simulation

## Implementation

- `prototypes/collection-sync-repository.js`: deterministic in-memory repository adapter with owner-scoped collections, revision checks, operation ledger, tombstones, and a simulated atomic commit boundary.
- `supabase/tests/phase-3.55-remote-sync-repository.test.ts`: eight end-to-end Deno tests that send authenticated requests through the Phase 3.54 endpoint into the adapter.
- No browser integration, network, Supabase SDK, production database, credentials, or persistent storage.

## Guarantees exercised

- Identity is injected only by the endpoint's verified principal; owner IDs in payloads are not used.
- Foreign and missing collections share the same not-found outcome.
- Exact operation retries return the original acknowledgement without a second mutation.
- Reusing an operation ID with changed content is rejected.
- Stale revisions return the current snapshot without mutation.
- Tombstones reject later writes; restore requires a new collection ID.
- Create, add, remove, update, delete, and reorder actions validate payloads and membership.
- A simulated commit failure writes neither collection state nor operation ledger; retry then succeeds.

## Production boundary

The adapter is an in-memory simulator, not a persistent implementation. A future PostgreSQL adapter must perform ownership check, idempotency lookup, revision comparison, mutation, revision increment, and acknowledgement ledger write in one transaction. It must use a per-request user-scoped Supabase client so RLS remains active, never a service-role key for listener-owned data. Validate with two real Auth-issued sessions before rollout.

No production schema, RLS, grants, Data API exposure, Edge Function, secrets, listener records, or deployment changed.
