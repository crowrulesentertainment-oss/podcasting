# Phase 3.172 — Concurrency, Idempotency & Transaction Rollback

## Scope and safety
This phase extends the disposable PostgreSQL 16 CI harness only. Each run provisions an ephemeral database, loads the Phase 3.171 test fixture, injects one test-only failure trigger, runs integration tests, and destroys the service container. No Supabase project, production database, credentials, or live user records are accessed.

## New executable coverage
- Two independent transactions submit the same operation ID and identical payload concurrently; both receive the same acknowledgement and only one playlist is created.
- Reusing a committed operation ID with a different payload is rejected.
- Two independent edits race against the same playlist revision; exactly one is acknowledged and the other receives a conflict, with only one revision increment.
- A deliberately injected failure during operation-ledger insertion proves the earlier playlist insert is rolled back atomically.

## Test mechanics
The test client uses separate PostgreSQL transactions and applies `SET LOCAL ROLE authenticated` plus a transaction-local mock JWT subject. The rollback probe trigger is installed only in the disposable CI database and removed by the test. Synthetic UUIDs are used throughout.

## Interpretation and limitations
These are integration tests against the Phase 3.171 contract prototype, not proof that the live Supabase schema or RPC matches it. The mock `auth.uid()` remains a controlled test substitute, not JWT cryptographic verification. The concurrency tests exercise PostgreSQL row/advisory locking but are not a load test and do not establish behavior across Supabase's API gateway, PostgREST, edge runtime, or real client retry conditions. Additional payload allowlisting, malformed-request, anon-role, and broader reorder/add/remove race tests remain future work.

## Release decision
**Production: NO-GO.** No production DDL, RPC deployment, grants, RLS changes, client integration, feature flag, dual write, or cutover is included. The legacy Listener Studio path is unchanged. Production approval and fresh read-only schema/security verification remain mandatory.
