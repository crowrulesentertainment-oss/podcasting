# Phase 3.70 — Staging Integration Readiness Package

**Status:** review package only  
**Branch:** `main`  
**Deployment decision:** NO-GO until every gate below is evidenced  
**Environment touched:** none; no staging or production resources were provisioned or changed

## Purpose and boundary

Phases 3.66–3.69 prove an in-process prototype using injected Auth, limiter, client, and repository adapters plus deterministic fixtures. They do not prove a real Supabase JWT, PostgREST, RLS policy, database transaction, shared limiter, or Edge Function deployment. This package turns those gaps into explicit staging acceptance gates. It is not a migration, deployment script, schema proposal to apply blindly, or approval to connect to production.

## 1. Server-side Supabase client contract

A future server adapter must:

- Read the project URL and publishable key from server-side runtime configuration. The publishable key is not a secret, but it must never be confused with a secret/service-role key.
- Receive the bearer token only from the already-verified HTTP Authorization header. Never accept an access token, owner ID, role, or principal ID from request JSON.
- Create a request-scoped Supabase JS client; do not share a mutable client or user session between requests.
- Configure server auth with `persistSession: false`, `autoRefreshToken: false`, and `detectSessionInUrl: false`.
- Forward the caller's token as the Authorization bearer header for PostgREST/RPC. Do not use a service-role/secret key, `auth.admin`, or a privileged database connection for user operations.
- Avoid logging bearer tokens, cookies, request bodies containing private collection data, or raw database errors.
- Dispose of references promptly and ensure concurrent requests cannot overwrite one another's Authorization header.

Illustrative shape only (not deployable configuration):

```ts
const userClient = createClient(projectUrl, publishableKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
  global: {
    headers: { Authorization: `Bearer ${verifiedAccessToken}` },
  },
});
```

Before implementation, verify the installed Supabase JS version and its supported server-side client options. The example is a contract sketch, not a claim that the current prototype constructs this client.

## 2. Authentication and signing-key rotation gate

Use Supabase Auth SDK verification (`auth.getClaims(token)` or another currently supported, documented verification API) rather than decoding JWTs locally. Pin the exact expected issuer to the staging project's Auth issuer.

Staging evidence required:

- Valid, non-anonymous authenticated user accepted.
- Invalid signature, malformed token, wrong issuer, wrong audience, wrong role, anonymous user, missing/invalid subject, expired token, and future-issued token rejected.
- Verify that the verified subject is a UUID and is the sole source of request identity.
- Exercise the project's current signing-key configuration. Rotate/add a staging signing key using the supported dashboard/CLI process, then verify tokens signed by the active key and behavior for tokens signed by a retired key according to the project's configured overlap/retirement policy.
- Confirm JWKS refresh/cache behavior across key rotation; do not implement an independent JWKS cache unless separately justified and reviewed.
- Confirm clock-skew policy and ensure secrets/private signing keys never enter logs, browser bundles, Git, or CI artifacts.

Do not rotate production keys as part of this phase.

## 3. Data API exposure, grants, and RPC review

Before any staging RPC call, inventory the exact tables, views, functions, schemas, and Data API exposure. Record the result; do not infer exposure from the presence of a SQL object.

Review each operation for:

- Explicit schema exposure and API access requirements.
- Least-privilege grants: no accidental `PUBLIC` or `anon` execution/read/write access; authenticated access only where needed.
- Function schema qualification and a fixed, reviewed `search_path`.
- Prefer `SECURITY INVOKER` so caller privileges and RLS remain effective. Any proposed `SECURITY DEFINER` exception requires a separate threat model, ownership review, fixed search path, strict input validation, and explicit approval.
- No browser-supplied owner ID, role, or authorization decision.
- No bypass of RLS via service-role credentials or privileged connection.
- No broad table grants merely to make a function work.

No grants, schema exposure, or functions are changed by this document.

## 4. RLS and two-user staging test matrix

Create two ordinary, non-admin staging users (A and B) with separate sessions. Use the actual user-scoped client and actual proposed RPC/query.

| Test | User A | User B | Required result |
|---|---|---|---|
| Create collection | Create own collection | — | A can create; owner is derived from `auth.uid()` |
| Read own collection | Read A | — | Allowed |
| Read another owner | — | Attempt read A by known ID | No row/data disclosure |
| Update another owner | — | Attempt update A | Denied/no mutation |
| Delete another owner | — | Attempt delete A | Denied/no mutation |
| Forged owner field | Submit B's ID in payload | — | Ignored or rejected; cannot change ownership |
| Anonymous request | No session | — | Denied |
| Expired/revoked session | Invalid session | — | Denied before data operation |
| Tombstone visibility | Read own deleted record | Read A's deleted record | Owner semantics preserved; no cross-user leak |
| Direct table access | Query protected table | Query protected table | Only explicitly intended operations permitted |

Capture SQL/API outcomes and confirm no unauthorized rows changed. A successful HTTP response alone is insufficient evidence; inspect database state using a separately authorized test/admin channel.

## 5. Transaction, idempotency, and concurrency contract

The production transaction boundary must atomically commit the collection mutation, revision increment, idempotency record, and tombstone state. A partial success is not acceptable.

Required staging evidence:

1. First valid operation commits once and returns the expected revision.
2. Exact replay with the same operation/idempotency key returns the original acknowledgement without a second mutation.
3. Reuse of the same key with a different payload returns an idempotency mismatch.
4. Stale base revision returns a conflict and current authorized snapshot.
5. Two concurrent operations against the same base revision produce one valid winner and one deterministic conflict (or an explicitly documented serialization outcome).
6. A forced failure after the mutation statement but before transaction completion rolls back both data and idempotency ledger.
7. Retrying after rollback succeeds exactly once.
8. Deletion tombstones prevent stale clients from resurrecting deleted collections.
9. User B cannot infer A's collection existence, revision, idempotency key, or private content through error differences.

Use disposable staging fixtures and preserve logs/queries sufficient to prove the invariants. Do not test by destructive changes to production records.

## 6. Shared rate limiter and endpoint controls

The current prototype's limiter is not evidence of a multi-instance production limiter. Before staging approval:

- Use a shared atomic backend with a documented key, window/token algorithm, TTL, and retry-after semantics.
- Key limits by verified principal (and optionally a separate IP/abuse dimension); never trust a body-supplied identity.
- Prove concurrent requests across two endpoint instances cannot exceed the agreed quota.
- Fail closed with a bounded retryable response when the limiter is unavailable.
- Preserve origin allowlist, POST-only behavior, bounded UTF-8 JSON body parsing, content-type checks, and authentication-before-body-parse ordering.
- Verify CORS preflight allows only required headers/methods and never uses wildcard origins with credentials.
- Apply upstream platform limits and request timeouts; avoid leaking stack traces or database error details.

Set concrete quota values only after product traffic and abuse review; this document does not invent them.

## 7. Observability, privacy, and operations

Log structured event IDs, request correlation IDs, outcome classes, latency, limiter outcome, and safe revision metadata. Do not log access tokens, refresh tokens, cookies, full private collection payloads, or raw SQL errors.

Define alerts for elevated authentication failures, RLS denials, idempotency mismatches, conflict spikes, limiter failures, elevated 5xx, and transaction latency. Document retention/access controls for logs and provide a way to correlate a client retry without exposing the idempotency key in public analytics.

## 8. Rollback and go/no-go checklist

Staging activation remains NO-GO until each item is reviewed and evidenced:

- [ ] Schema/table/view/function inventory and Data API exposure approved.
- [ ] Grants and RLS policy review approved.
- [ ] User-scoped server client implementation reviewed; no service-role key.
- [ ] Real staging Auth verification and signing-key rotation tests pass.
- [ ] Two-user RLS matrix passes against actual staging resources.
- [ ] Atomic transaction, idempotency, concurrency, tombstone, and rollback tests pass.
- [ ] Shared limiter multi-instance tests pass.
- [ ] CORS, body limits, timeouts, and error redaction reviewed.
- [ ] Logs, alerts, retention, and incident owner documented.
- [ ] Rollback procedure tested in staging and data recovery implications documented.
- [ ] Explicit approval recorded for staging deployment.

Rollback must disable the staging endpoint/route first, then revert only the reviewed staging deployment or function version. Do not drop tables, erase idempotency records, reverse unrelated migrations, or change production resources as a rollback shortcut. If a schema change is eventually approved, provide a separate forward/rollback migration pair and verify dependency order before applying it.

## Phase completion

This phase is complete as a written readiness contract only. It does not make the integration staging-ready by itself. The next safe step is a read-only staging inventory and test-environment selection, after explicit approval to access a staging project. Production remains untouched and requires separate explicit approval.
