# Phase 3.67 — Endpoint Integration Simulation

**Status:** isolated composition and integration tests  
**Branch:** `main`  
**Staging/production:** untouched  
**Deployment decision:** NO-GO

## What changed

`prototypes/supabase-collection-sync-endpoint.js` composes:
- the Phase 3.66 `createSupabaseAuthVerifier`, which delegates cryptographic verification to a supplied Supabase Auth client's `getClaims(accessToken)`;
- the Phase 3.61 hardened fetch endpoint, preserving exact CORS, bearer parsing, body limits, generic errors, and auth-before-quota ordering.

The composition receives the Auth client, shared limiter, and user-scoped operation adapter from its caller. It does not create a client, load secrets, make network calls, or deploy anything.

## Integration guarantees exercised

- Verified claims become the only principal identity passed into quota and repository adapters.
- Invalid, expired, and anonymous tokens return 401 before quota consumption.
- Quota runs after Auth and before JSON parsing.
- Quota denial and limiter outage prevent repository mutation.
- Distinct verified users receive isolated in-memory quota buckets in the deterministic test.
- Caller-supplied owner/user fields in the operation payload cannot override the verified principal.
- Malformed JSON does not reach the repository.

## Test boundary

`supabase/tests/phase-3.67-endpoint-integration.test.ts` uses a fake Supabase Auth client with deterministic claims and the Phase 3.62 in-memory limiter. The fake client does not verify JWT signatures, call Supabase, test real JWKS rotation, or provide distributed quota guarantees. Those remain staging gates. The repository callback is a spy/simulation, not a real database adapter.

## Required before staging

1. Use an approved staging project and pinned Supabase JS SDK.
2. Supply a server-configured Auth client and verify real signed tokens for two real staging test users.
3. Use the approved atomic PostgreSQL limiter adapter, not the in-memory test store.
4. Supply a user-scoped Supabase data adapter that preserves RLS and transactional ownership/idempotency.
5. Test concurrent multi-instance quotas, signing-key rotation, invalid/revoked tokens, anonymous users, and rollback.
6. Confirm no bearer tokens or raw claims are logged; verify alerting and rollback.

**No staging project, Auth users, keys, secrets, production schema, RPC, or endpoint were created or changed. The root launch page remains protected.**
