# Phase 3.54 — Authenticated Remote Sync Endpoint Prototype

## Scope

An isolated fetch-compatible endpoint prototype is implemented in `prototypes/collection-sync-endpoint.js`. It is not a Supabase Edge Function, is not wired to the browser, and has no Supabase SDK, network calls, credentials, or database access.

## Request flow

1. Accept POST only.
2. Require exactly one Bearer token in the Authorization header.
3. Pass the token to an injected verifier. A production adapter must verify it with Supabase Auth (for example, `auth.getUser(token)`) and return the authenticated user's stable ID. Never decode JWT claims locally and trust them without cryptographic verification.
4. Parse JSON and run the Phase 3.52 strict request validator. Client identity fields are rejected.
5. Pass the verified principal separately from the request envelope to the repository adapter.
6. Production repository adapter must use a user-scoped Supabase client carrying the caller's Authorization header so Postgres RLS is enforced. Do not use service-role credentials for user data operations.
7. Return minimal status-specific responses with `Cache-Control: no-store`; hide database errors and make forbidden/missing collection responses indistinguishable.

## Response mapping

| Outcome | HTTP | Client handling |
|---|---:|---|
| Acknowledged | 200 | Accept exact operation ID and revision |
| Invalid request | 400 | Do not retry |
| Missing/invalid session | 401 | Re-authenticate |
| Conflict | 409 | Keep operation and show conflict review |
| Forbidden / missing / deleted | 404 | Do not reveal collection existence |
| Idempotency mismatch | 409 | Stop and surface a safe error |
| Temporary failure | 503 | Retain queue item and retry with backoff |
| Wrong method | 405 | Correct client request |

## Test coverage

Seven Deno tests cover trusted identity injection, invalid/missing bearer sessions, method enforcement, invalid JSON, client owner spoofing, conflict/forbidden/idempotency/retryable response mapping, internal error redaction, and missing adapter configuration.

## Production integration requirements (not implemented)

- Use a server-side Supabase client initialized per request with the caller's Authorization header.
- Verify the token through Supabase Auth; do not trust user-editable `user_metadata` for authorization.
- Keep RLS enabled and use least-privilege grants. Do not bypass RLS with `SECURITY DEFINER` or a service-role client.
- Treat endpoint and database authorization as defense in depth; the repository/database must still enforce ownership.
- Add integration tests using two real Auth-issued sessions before rollout.
- Rate-limit by authenticated principal, cap request/body size at the edge, and avoid logging bearer tokens or private collection content.

## Verification boundary

The Deno tests use injected mock adapters and do not validate real JWT cryptography, Supabase Auth, RLS, or network deployment. This is intentionally a testable endpoint shape, not production-ready authentication. No production schema, RLS, grants, Data API exposure, Edge Function, secret, listener data, or deployment was changed.
