# Phase 3.184 — Server-Authoritative Queue Read Contract

**Status: framework-neutral contract prototype and synthetic tests only. No Supabase endpoint or database integration is deployed.**

## Endpoint contract

- Protocol: `playlist-queue-dashboard/v1`.
- Method: authenticated read-only request.
- Authorization: bearer access token verified by a trusted verifier for signature, issuer, audience, expiry, and the applicable revocation/session policy.
- Principal: `sub` from the verified JWT, with role `authenticated`. Never authorize from URL/body owner IDs, `user_metadata`, or client state.
- Data access: use a user-scoped Supabase client carrying the verified user's access token so PostgreSQL evaluates `auth.uid()` and RLS. Do not use a service-role client or a caller-supplied owner filter.
- Pagination: default 25, maximum 50; opaque cursor length 1–256 characters.
- Query allowlist: `limit`, `cursor` only. `owner_id` and `user_id` are rejected.
- Response protocol: `playlist-queue-dashboard/v1`; allowlisted record fields only: operation UUID, action, playlist UUID/null, status, attempts, created/updated timestamps, lease expiry/null. No owner IDs, episode IDs, raw payloads, snapshots, lease tokens, worker IDs, or free-form errors.
- Allowed actions and statuses are explicit enums. Invalid rows fail closed.
- No write, retry, reconcile, acknowledge, discard, or mutation method exists.

## Trust boundary

The framework-neutral handler requires two injected capabilities:
1. `verifyBearerToken(token)`: a real deployment must cryptographically validate signature and claims against the configured Supabase project and must not trust decoded-but-unverified JWT content.
2. `readOwnedQueue({accessToken, limit, cursor})`: a real deployment must use the user's token in a user-scoped Supabase request. RLS and `auth.uid()` enforce ownership. The handler deliberately does not pass an owner ID to the query layer.

This prototype cannot prove the correctness of either external implementation. The synthetic verifier and read function are test doubles only. A deployment must separately review JWT verification, token refresh/revocation assumptions, RLS, table grants, exposed schema, query bounds, and pagination stability.

## Verification

Run:

```sh
node supabase/tests/phase-3.184-queue-server-read-contract.test.mjs
```

Tests cover invalid/missing authentication, authenticated-role enforcement, ignored user metadata, rejection of caller owner filters, bounded pagination, strict response allowlisting, privacy minimization, and malformed rows.

## Production gate

- Separate staging Supabase project required; production project is not staging.
- Staging RLS/GRANT and cross-account adversarial tests required.
- No service-role key in browser or public client.
- No production schema/RPC/policy/grant changes or endpoint deployment without explicit approval.
- This contract prototype is not connected to the Phase 3.183 dashboard adapter or Listener Studio.
