# Phase 3.65 — Staging Authentication and Rate-Limit Security Blueprint

**Status:** design and static contract tests only  
**Branch:** `main`  
**Production project:** untouched  
**Release decision:** NO-GO until the staging gates below pass

## Purpose

Connect the isolated sync endpoint (Phases 3.54/3.61) and disposable PostgreSQL quota counter (Phase 3.64) into a secure staging design. This phase does not create a staging project, deploy an Edge Function, add secrets, or change any hosted database object.

## 1. Supabase Auth verification

The production adapter must verify the supplied bearer access token with the supported Supabase Auth client API:

- Prefer `supabase.auth.getClaims(accessToken)` for cryptographic token verification and verified claims. Supabase documents local verification using the project's published JWKS for asymmetric signing keys, with a fallback validation path for symmetric signing keys.
- Use `supabase.auth.getUser(accessToken)` when the handler needs the current Auth user record or a fresh server-side confirmation. Do not substitute `getSession()` or a session's embedded user object for server-side verification.
- Treat any Auth error, missing claims, malformed token, expired token, wrong issuer/audience, unsupported signing algorithm, unknown key ID, or failed key refresh as unauthenticated. Never fall back to decoding the JWT without signature verification.
- Derive the principal only from the verified `sub` claim (and, where applicable, confirm the Auth user ID returned by `getUser` matches it). Require a valid UUID and the expected authenticated role for this endpoint. Do not authorize from `user_metadata`, request JSON, query parameters, or caller-supplied headers.
- Allow the Supabase verifier/client to manage published signing keys and key rotation. Do not pin a JWT secret or a single public key in source code. Test both current and rotated signing keys in staging.
- Reject anonymous sessions for this feature even though anonymous users can have the Postgres `authenticated` role. Authentication must be a real verified Supabase user identity, not merely a Postgres role string.

The isolated prototype's `verifyAccessToken` injection remains a seam, not a real verifier. The staging adapter must be implemented with the current pinned Supabase JS client and a server-only publishable key (or other supported server configuration); never place a secret/service-role key in browser code. Any elevated key, if separately justified, must remain server-side and must not replace user-scoped RLS authorization.

## 2. Request and endpoint order

The hardened endpoint's order remains:

1. Enforce exact CORS allowlist and handle OPTIONS without touching Auth, quota, or data.
2. Require POST and a strict Bearer header.
3. Verify token with Supabase Auth; derive the immutable principal from verified claims.
4. Consume the shared database quota using only the verified principal and a server-defined route bucket.
5. Enforce the streamed request byte limit, parse JSON, and validate the protocol envelope.
6. Invoke the user-scoped operation adapter and enforce ownership/revision rules transactionally.
7. Return generic errors, `Cache-Control: no-store`, and bounded retry information.

The quota must run before JSON parsing and before repository/database mutation. Invalid tokens must not consume a user quota. The limiter must fail closed with a safe retryable 503 if its backing store is unavailable. Keep separate upstream IP/perimeter controls: a per-user database quota is not a DDoS or ingress defense.

## 3. PostgreSQL limiter ownership and grants

Phase 3.64's CI fixture deliberately uses a narrow `SECURITY DEFINER` function because API roles cannot write the backing counter table directly. That pattern is **not approved for production as-is**.

Before staging implementation:

- Prefer `SECURITY INVOKER` if the chosen database authorization design can safely grant the minimum required operation without exposing counter rows or allowing clients to manipulate counters.
- If a narrowly scoped `SECURITY DEFINER` function is genuinely required, place it in a non-exposed private schema, use a dedicated `NOLOGIN` function-owner role with only the required table privileges, fixed search path, fully qualified object references, explicit `auth.uid()` non-null check, strict argument bounds, and no dynamic SQL.
- Revoke function execution from `PUBLIC` and `anon`; grant only the required role. Revoke direct table access from API roles. Confirm schema exposure settings independently from RLS.
- Review function ownership, role membership, default privileges, grants, RLS behavior, and Supabase Advisors output. Never assume RLS protects a `SECURITY DEFINER` function's owner-level operations.
- The RPC must use database-derived identity, server clock, atomic conditional upsert, and one quota namespace per operation route. Do not accept a principal ID from the caller.
- Cleanup must be bounded and observable. Do not add cron/scheduler resources until the operational plan is approved.

## 4. Staging acceptance matrix

A separately approved staging project must pass all of the following before a production proposal:

| Area | Required evidence |
|---|---|
| Auth positive | Two real Supabase Auth users obtain valid tokens and can sync only their own collections |
| Auth negative | Missing, malformed, expired, revoked/invalid, wrong-project, wrong-audience, unknown-key, and forged tokens return 401 |
| Claims | User A cannot impersonate User B via JSON, headers, metadata, or altered subject |
| Anonymous | Anonymous Auth sessions are rejected for collection sync |
| Rotation | Valid tokens signed before and after a signing-key rotation verify during the supported overlap |
| Quota | Concurrent multi-instance requests never exceed per-user/per-route quota |
| Isolation | Different users and route buckets have independent quotas |
| Ordering | Auth happens before quota; quota before body parse and data mutation |
| Outage | Limiter failure is fail-closed; no repository mutation occurs |
| Database | Only intended RPC execution is granted; direct backing-table access is denied |
| RLS | User-scoped operation client and database policies prevent cross-user reads/writes |
| Reliability | Idempotent retry, stale revision conflict, tombstone, transaction rollback, and account-switch tests pass |
| Operations | Bounded cleanup, metrics, alert thresholds, backup/restore, and rollback are rehearsed |
| Load | Sustained and burst tests establish latency, connection use, contention, and safe limits |

Use two separately created staging users and synthetic data only. Never copy production user data into staging for this test. Record test IDs and aggregate outcomes, not bearer tokens, raw JWTs, collection contents, or personal data.

## 5. Rollout and rollback

1. Obtain explicit approval for a staging project and its cost/plan.
2. Verify project URL, Auth issuer, signing-key configuration, Data API exposed schemas, and API key type.
3. Implement the real Auth verifier and user-scoped adapter behind a disabled feature flag.
4. Review private-schema function ownership/grants with a database security reviewer; run Advisors.
5. Apply staging-only schema through a reviewed migration, then test two-user access, concurrency, and failure modes.
6. Enable only for test accounts; monitor aggregate latency, 401/403/409/429/503 rates, quota contention, and cleanup.
7. Rehearse disabling the feature flag and rolling back the staging migration while preserving user-local collections.
8. Produce a separate production change proposal. Production remains off until explicit approval.

## Current limitations and decision

- No real Supabase Auth verifier has been wired into the prototype.
- No staging project, users, keys, secrets, schema, RPC, function, scheduler, or endpoint has been provisioned.
- Phase 3.64 is a disposable PostgreSQL simulation whose `auth.uid()` shim does not verify JWT signatures.
- The in-memory rate limiter is not distributed; the PostgreSQL fixture validates atomic quota semantics but is not deployed.
- The endpoint prototype is not a deployed Supabase Edge Function and does not yet contain a production user-scoped Supabase adapter.

**Decision: NO-GO for staging deployment or production deployment until explicit staging approval and every acceptance gate is evidenced.**
