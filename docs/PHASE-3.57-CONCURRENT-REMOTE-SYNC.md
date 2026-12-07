# Phase 3.57 — Concurrent Multi-Session Sync and Race-Condition Testing

## Scope

Adds a disposable PostgreSQL integration script that opens independent `psql` sessions and exercises the transaction serialization behavior under actual concurrent connections.

## Scenarios

1. **Same-operation race:** two sessions submit the same principal/operation key and identical request. The transaction-scoped advisory lock serializes them; both receive the same acknowledgement, while exactly one item and one revision increment are committed.
2. **Competing revision race:** two distinct operations start from the same expected revision. The collection row lock serializes the mutations; exactly one request is acknowledged and the other receives a conflict snapshot.
3. **Idempotency misuse:** reusing a committed operation key with a different payload is rejected.

The script uses a temporary `phase357` schema in the disposable PostgreSQL 17 CI service and drops it on exit. It does not run against the production Supabase project. This complements Phase 3.56's transaction and RLS tests; it does not claim JWT verification or load testing at production scale.

## Production considerations

- Preserve transaction-scoped per-principal operation locking and row-level revision compare-and-set.
- Retry only transient transport/database failures; surface revision conflicts for explicit resolution.
- Validate the production transaction function under realistic concurrency and inspect lock contention before enabling cross-device sync.
- Keep all production schema, grants, RLS, Data API exposure, Edge Function deployment, and live activation behind separate approval.
