# Phase 3.69 — Remote Sync End-to-End Simulation

**Status:** composed deterministic simulation and CI coverage  
**Branch:** `main`  
**Staging/production:** untouched  
**Deployment decision:** NO-GO

## What is composed

This phase exercises the complete in-process request path:

1. Supabase Auth `getClaims(accessToken)` verifier with issuer, audience, role, anonymous-user, subject, and time checks.
2. Hardened endpoint with exact CORS allowlist, bearer authentication, body bounds, and auth-before-quota ordering.
3. Verified-user rate limiter backed by the disposable in-memory atomic store.
4. User-scoped repository adapter that creates a fresh client for the supplied bearer token.
5. A deterministic database simulation that derives the effective user from the client's token, mirroring the intended `auth.uid()` trust boundary.

## Scenarios

- Verified user mutation and revision acknowledgement.
- Two-user isolation: a second user cannot read or mutate the first user's collection.
- Exact retry idempotency.
- Stale revision conflict with current snapshot.
- Tombstone/deletion protection.
- Failed commit rollback across collection state and idempotency ledger, followed by a successful retry.
- Per-user quota exhaustion before repository execution.

## Important limits

All Auth claims, user clients, rate-limit storage, and database behavior are deterministic fakes/in-memory fixtures. The database simulation is not PostgREST, a real Supabase JWT/RLS evaluation, or a PostgreSQL transaction. The phase does not prove production grants, Data API exposure, RLS policies, distributed rate limits, real signing-key rotation, or a live RPC. The repository's operation callback and user-client factory remain injected.

## Required before staging

1. Review the actual schema, Data API exposure, grants, RLS policies, and transaction function.
2. Implement a server-side user client using only the publishable key and request user's verified bearer token.
3. Test two real staging users and verify `auth.uid()` ownership under RLS.
4. Replace the in-memory limiter with the approved shared atomic backend.
5. Verify transaction rollback, concurrent retries, idempotency, deletion, stale revisions, and signing-key rotation.
6. Complete observability, secret-handling, and rollback review.

**No live Supabase project, schema, grants, RLS, RPC, Edge Function, secrets, Auth users, or production activation were created or changed. The protected root `index.html` was not modified.**
