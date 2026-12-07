# Phase 3.68 — User-Scoped Supabase Repository Adapter Simulation

**Status:** isolated adapter seam and deterministic tests  
**Branch:** `main`  
**Deployment:** NO-GO; staging/production untouched

## Implementation

- The hardened endpoint now passes the bearer token already verified by the Auth adapter into its trusted repository callback. It never takes a token from JSON.
- `prototypes/supabase-collection-sync-repository.js` creates a fresh user-scoped client for each operation through an injected `createUserClient(accessToken)` factory.
- A separately injected `invokeOperation({client, request})` performs the reviewed database operation using that client. The adapter does not construct a privileged client, use a service key, or assume a production table/function name.
- The adapter maps acknowledgements, revision conflicts, hidden/missing ownership, tombstones, invalid operations, idempotency mismatches, and transient database failures to the endpoint's existing result contract.
- Database errors are reduced to safe generic outcomes; SQL messages, owner IDs, and internal details are not forwarded.

## Required user-client construction

The real factory must create a per-request Supabase client using the project URL, a publishable key, and the verified request's bearer token in the global Authorization header. It must not use a service-role/secret key, a shared privileged singleton, or user metadata for authorization. This is the documented Supabase Edge Function pattern for retaining the caller's Auth context and RLS.

The function/RPC and schema name remain deliberately injected and unselected: production Data API exposure, grants, private-schema RPC access, ownership policies, and the final transaction function must be reviewed before choosing them.

## Tests and boundaries

`supabase/tests/phase-3.68-supabase-repository-adapter.test.ts` uses fake per-user clients and an injected operation callback. It tests fresh client creation, two-user client separation, missing credentials, conflict mapping, hidden ownership, tombstones, idempotency errors, and fail-closed database errors.

This is not a live Supabase integration, does not prove real RLS behavior, and does not create a database schema or RPC. The adapter's principal ID is retained as trusted endpoint context for audit/correlation; actual authorization must be enforced by the bearer token's Auth context and database RLS/transaction function, not by a caller-supplied owner field.

## Verification and rollout gates

- Phase 3.66 Auth verifier test type errors are being corrected independently; full CI must pass.
- Add real staging verification only after explicit approval: two real test users, signed tokens, distinct per-request clients, cross-user denial, RLS, idempotent replay, stale revisions, tombstones, rollback, and concurrent operations.
- No production migration, grants, policies, secrets, Data API configuration, Edge Function, or live listener data changed.
