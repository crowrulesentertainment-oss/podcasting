# Phase 3.116 — Collection Concurrency, Idempotency and Recovery Stress Tests

**Branch:** `main`  
**Status:** Disposable PostgreSQL multi-session harness  
**Production decision:** **NO-GO — candidate RPC is not approved for deployment**

## Coverage
- Adds an opt-in stress mode to the Phase 3.115 SQL fixture. Normal execution still runs transactionally and rolls back; stress mode retains the exact candidate schema and RPC for independent sessions.
- Concurrent exact duplicate requests, followed by a retry from a fresh connection to simulate a lost response.
- Different operations racing with the same expected revision.
- Identical operation UUIDs used by different owners.
- Changed-payload reuse of a committed idempotency key.
- An injected error after the RPC call but before commit, checking that membership, revision, and operation ledger all roll back.
- A delete/add race verifying soft-delete state and absence of post-delete membership.

## Boundaries
The harness runs only on disposable PostgreSQL 17 and drops the synthetic schema on exit. The reconnect case models a retry after a committed operation, not a real network partition or PostgREST lifecycle. The deletion test exercises a scheduled two-session race, not every possible interleaving. No operation-ledger pruning is implemented; retention needs an explicit product/recovery policy.

This does not verify hosted Supabase RLS, role grants, function ownership, Data API exposure, Storage, or browser behavior. Further review is required for payload limits, malformed/null values, SQLSTATE mapping, advisory-lock hash collisions, canonical request comparison, row-level privilege boundaries, and repeated stress under varied scheduling.

**No production Supabase objects, grants, policies, migrations, frontend code, or activation were changed.**
