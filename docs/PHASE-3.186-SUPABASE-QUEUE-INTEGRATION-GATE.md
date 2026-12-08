# Phase 3.186 — Supabase Queue Integration Gate

**Purpose:** Define the exact prerequisites and acceptance checks before connecting the queue read contract to a real Supabase project.

**Current state:** BLOCKED — no dedicated staging Supabase project is available in this workflow. The only connected Supabase project is production, which is explicitly out of scope for this phase.

## Non-negotiable environment gate

Do not connect the prototype to the production project. A dedicated staging project must be provisioned and explicitly identified before integration begins. Staging must have separate Auth, database, API keys, storage, and test accounts. Use synthetic accounts and synthetic queue rows only.

## Required server implementation

1. Deploy the read handler only to a server-side runtime after the exact platform and current Supabase documentation are reviewed.
2. Verify bearer JWT signature, issuer, audience, expiry, and the selected session/revocation policy. Authorization identity comes from the verified `sub`; never trust `user_metadata`.
3. Forward the verified user's access token to a user-scoped Supabase client/PostgREST request so database RLS and `auth.uid()` enforce row ownership.
4. Do not use a service-role/secret key for this user read path. Never expose secret credentials to browser code.
5. Do not accept caller-supplied owner/user IDs. Reject unsupported query parameters.
6. Keep response allowlisting, bounded pagination, and the existing protocol version. Do not return raw payloads, episode IDs, snapshots, lease tokens, worker IDs, or free-form errors.
7. Keep the feature gate OFF until all staging acceptance tests pass and a separate production activation decision is approved.

## Staging acceptance matrix

| Test | Expected result |
|---|---|
| No bearer token | 401; no database read |
| Invalid signature / issuer / audience | 401; no database read |
| Expired token | 401; no database read |
| Wrong role / missing valid subject | 401; no database read |
| User A reads own queue | Only A's rows |
| User A requests B's owner ID | Request rejected |
| User A attempts to access B's operation by ID/cursor | No B data returned |
| User B reads queue | Only B's rows |
| Sign-out / revoked session policy | Access denied according to documented revocation design |
| Anonymous request | Denied |
| Oversized page / malformed cursor | 400 |
| Unexpected database fields | Not serialized |
| Database timeout / upstream failure | Safe generic server error; no internal detail leaked |
| Repeated requests | Rate limit enforced at server boundary |
| Browser bundle inspection | No service-role or secret key present |

## Required evidence before production review

- Staging project reference and explicit confirmation that it is non-production.
- Reviewed deployment configuration and server-side secret inventory (names only; never paste values into chat or source).
- RLS policy and grants inspection in staging.
- Automated cross-account isolation and negative authorization results.
- Logs showing rejected requests without tokens or sensitive payloads.
- Rollback procedure and feature flag OFF verification.
- Independent approval for any production cutover.

## What this phase does not do

No Supabase project connection, database inspection, DDL, migration, grants, RLS change, Edge Function deployment, production write, real account access, or production activation. This document is a go/no-go checklist, not evidence that the integration is deployed or tested.
