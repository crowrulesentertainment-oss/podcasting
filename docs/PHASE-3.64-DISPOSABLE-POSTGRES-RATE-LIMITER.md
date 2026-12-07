# Phase 3.64 — Disposable PostgreSQL Rate-Limiter Implementation

**Status:** CI-only implementation and integration rehearsal  
**Target:** disposable PostgreSQL 17 service in GitHub Actions  
**Production project:** untouched

## What was implemented

- A disposable `phase364.rate_limit_buckets` table with a principal/route/window primary key and a cleanup index.
- A fixed-window `phase364.consume` database function using a single conditional `INSERT ... ON CONFLICT DO UPDATE ... WHERE request_count < limit RETURNING` operation.
- Server-derived principal identity via the test `auth.uid()` shim; no client-supplied user ID.
- Database clock and server-calculated reset/retry information.
- Strict server-side validation for route bucket, quota, and window bounds.
- An intentionally narrow `SECURITY DEFINER` function in a non-exposed synthetic schema. The API role receives function execution only and cannot directly read or write backing counters. The fixed search path, explicit verified-identity check, execute revocations, and narrow authenticated grant are part of the exercise. Production design must review function ownership and deployment role carefully.
- RLS is enabled on the backing table as defense in depth. The function's owner executes the counter operation; this is not a claim that the fixture proves a production RLS boundary.

## Integration coverage

The shell harness opens independent PostgreSQL sessions and checks:

1. 32 simultaneous requests against a quota of seven produce exactly seven allowed results and 25 denials.
2. The stored count never exceeds the configured limit.
3. Different authenticated principals and route buckets have independent counters.
4. Exhaustion returns a positive, bounded retry countdown.
5. A new fixed window allows requests again.
6. A surrounding transaction rollback removes the quota increment.
7. Bounded expiry cleanup removes expired buckets.
8. Authenticated API role cannot directly select or mutate the backing table.

The fixture's `auth.uid()` reads a synthetic session setting. It models principal derivation for SQL tests; it does **not** verify JWT signatures or replace a real Supabase Auth staging test.

## Important limits

- This is not a deployable Supabase migration. The SQL creates only a temporary `phase364` schema in the disposable CI database.
- No live Supabase table, function, grant, RLS policy, Edge Function, secret, scheduler, or project setting changed.
- The prototype uses a fixed window, not a sliding window or token bucket.
- Cleanup is exercised as a bounded SQL batch; no cron job or scheduled cleanup was provisioned.
- Database atomicity is tested under concurrent sessions, but sustained load, multi-region latency, operational alerts, and real Auth staging remain separate gates.
- The database quota is not an ingress defense. Upstream IP/request limits are still required to reduce traffic before it reaches Postgres.

## Release decision

**NO-GO for production deployment.** This phase validates the core SQL concurrency and transaction semantics in disposable PostgreSQL only. A separately approved staging phase must verify actual Auth claims, function ownership, grants, schema exposure, database load, cleanup scheduling, outage behavior, and rollback before any production proposal.
