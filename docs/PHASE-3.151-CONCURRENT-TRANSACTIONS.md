# Phase 3.151 — Concurrent Transaction & Failure Testing

**Synthetic PostgreSQL CI fixture only. Not production SQL.**

## Coverage

- Two independent `psql` client processes submit the same owner/operation/request simultaneously.
- Both sessions must receive byte-identical acknowledgements, while revision increments exactly once and the idempotency ledger has exactly one row.
- Two distinct operations race using the same expected revision. Row locking must produce exactly one acknowledgement and one conflict; final revision advances once.
- An injected exception after the revision update proves that PostgreSQL rolls back both the mutation and idempotency ledger insert from the failed function statement.
- A second synthetic owner cannot mutate the first owner's playlist.
- `SECURITY INVOKER`, owner-scoped RLS, and revoked anonymous execute are exercised in the disposable schema.

## Execution

GitHub Actions starts temporary PostgreSQL 17, creates disposable roles, then runs two separate client processes in the race tests. A small sleep inside the test function widens the contention window; correctness assertions rely on final database state and returned outcomes, not elapsed-time measurements.

## Boundaries

- Synthetic UUIDs and schemas `phase3151` / `phase3151_auth` only.
- The fixture intentionally models transaction serialization and rollback; it is not a copy of the production schema or an applied migration.
- It does not prove production RPC integration, production RLS parity, or browser-level behavior.
- No production Supabase schema, grants, policies, functions, data, storage, or Listener Studio code is changed.
