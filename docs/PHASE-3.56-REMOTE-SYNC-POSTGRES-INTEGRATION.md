# Phase 3.56 — PostgreSQL Remote Sync Transaction Integration

## What changed

- Added `supabase/tests/phase-3.56-remote-sync-postgres-integration.sql`, a disposable PostgreSQL 17 integration fixture.
- The fixture models private owner-scoped collection, ordered-item, and operation-ledger tables with RLS enabled.
- A `SECURITY INVOKER` transaction function derives the principal from `auth.uid()`, serializes identical owner/operation keys with a transaction-scoped advisory lock, locks the collection row, compares revisions, applies a mutation, increments the revision, and writes the idempotency acknowledgement in the same transaction.
- The operation fingerprint is computed in the database from a canonical `jsonb` request object; client-supplied owner identity is not an input.
- Tests exercise exact replay, key reuse with a different request, stale revision conflict, owner isolation, forged-owner rejection, item ordering, tombstones, and rollback after a simulated post-mutation failure.

## Verification boundary

The CI workflow runs this SQL only against its ephemeral PostgreSQL 17 service. The script creates a temporary schema and ends with `ROLLBACK`; it does not create a migration or touch the CrowRules Supabase project.

The fixture's `auth.uid()` shim trusts a test session setting and is not JWT verification. Authentication remains the responsibility of the Phase 3.54 endpoint. The advisory lock is the serialization primitive for duplicate operation IDs; this single-script test verifies its transactional placement and replay semantics, but is not a multi-process load or race stress test. A later concurrency phase should exercise competing PostgreSQL sessions.

## Production design requirements

- Use a per-request user-scoped Supabase client so RLS remains active; never use a service-role key for listener-owned rows.
- Keep parent and child tables private until Data API exposure and explicit grants are reviewed.
- Preserve unique owner/operation idempotency keys and transaction-scoped serialization.
- Treat a stale revision as a conflict, not an implicit last-write-wins update.
- Return the same not-found behavior for missing and foreign-owned collections.
- Keep token verification, origin policy, rate limiting, and safe HTTP response mapping at the endpoint boundary.

No production schema, migration, RLS policy, grant, Data API exposure, Edge Function, secret, listener record, or live sync behavior was changed.
