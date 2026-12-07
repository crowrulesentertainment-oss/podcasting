# Phase 3.53 — Server Authorization and Idempotency Simulation

## Deliverable

A disposable PostgreSQL integration test in `supabase/tests/phase-3.53-server-authorization-idempotency.sql`. CI runs it against the existing ephemeral PostgreSQL 17 service after the Supabase-compatible fixture bootstrap. It creates only a temporary `phase353` schema inside that disposable database and rolls the transaction back at the end.

## Covered guarantees

- Two distinct authenticated principals see only their own collection and child rows.
- RLS `USING` and `WITH CHECK` owner predicates block forged owner IDs.
- Child access is authorized through the parent collection.
- An exact operation replay returns the original acknowledgement and does not duplicate the child row.
- Reusing an idempotency key with a different request is rejected.
- A stale base revision returns a conflict snapshot instead of applying last-write-wins.
- A failure after a child write rolls back the child row and parent revision together.
- A deleted collection rejects stale edits; restoration uses a new collection ID.
- The operation handler is a `SECURITY INVOKER` function in the test-only schema.

## Important limits

This is a behavioral security simulation, not a production Supabase migration or deployed endpoint. The CI fixture defines a minimal `auth.uid()` shim based on a session setting to model two verified principals. It does not validate JWT cryptography or Edge Function token verification. Those require a separate endpoint integration stage with real Supabase Auth-issued sessions.

The SQL function is test-only and intentionally has a simulated failure action to verify transactional rollback. Do not copy it directly into production. No production table, policy, grant, function, secret, Data API exposure, or listener account was changed.

## Verification

CI runs the SQL with `psql -v ON_ERROR_STOP=1` against the disposable PostgreSQL 17 service. The SQL transaction is rolled back after all assertions, leaving no persistent schema objects or fixtures.
