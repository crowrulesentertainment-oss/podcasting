# Phase 3.59 — Staging-Only Cross-Device Collection Sync Implementation Blueprint

**Status:** design only; not approved for deployment  
**Target:** disposable PostgreSQL 17 first, then separately approved staging project  
**Production project:** untouched

## Decisions carried forward

- Dedicated show-based collection storage. Do not repurpose `cr_podcast_playlists_v5` (episode playlists) or `community_collections` (discovery bookmarks).
- Proposed objects: `private.cr_listener_collections`, `private.cr_listener_collection_shows`, and `private.cr_listener_collection_operations`.
- Preserve Supabase Auth and existing RLS. The authenticated user is derived only from the verified JWT / `auth.uid()`; never accept an owner ID from the request.
- One transaction owns idempotency, owner check, revision compare, mutation, revision increment, tombstone, and stored response.
- Production schema, grants, Data API settings, Auth configuration, Edge Functions, secrets, and activation remain unchanged until explicit approval.

## Recommended request path

1. Browser sends a bounded JSON request to a dedicated Edge Function using the current Supabase access token in the Authorization bearer header.
2. Edge Function handles OPTIONS, enforces an exact origin allowlist, rejects unsupported methods/content types, and checks declared and streamed body size before JSON parsing (proposed hard limit: 32 KiB).
3. Apply per-user and per-IP rate limits at the edge. The initial staging values should be conservative and configurable; do not rely on process-memory counters in a horizontally scaled function.
4. Verify the token with Supabase Auth using the supported server-side verification flow (for example, `auth.getUser(token)`; do not trust decoded, unverified claims). Fail closed if verification fails.
5. Create a user-scoped Supabase client carrying the same bearer token and the publishable key. Never use a service-role/secret key for listener data operations.
6. Invoke one narrowly scoped Postgres RPC. The RPC is `SECURITY INVOKER`, requires `auth.uid() IS NOT NULL`, and performs the full operation atomically.
7. Return only the contract's acknowledged, conflict, rejected, or retryable envelope. Do not expose SQL errors, internal table names, another user's collection existence, or raw tokens.

## Database and API boundary

- Keep data tables in a non-exposed `private` schema. Do not add that schema to the Data API exposed-schema list.
- Expose only the single RPC in `public` (or another explicitly reviewed API schema). Because public-schema table auto-exposure was enforced on 2026-10-30, verify the project's Data API settings before any staging rollout; do not assume table exposure or grants.
- The public RPC must be `SECURITY INVOKER`, have a fixed safe `search_path`, schema-qualify every object, and have EXECUTE revoked from PUBLIC and anon then granted only to authenticated.
- Grant authenticated only the minimum schema usage and table privileges required by the invoker function. Apply RLS to every private table as defense in depth; owner predicates must use `(select auth.uid())`. UPDATE policies require both USING and WITH CHECK.
- Revoke unnecessary anon DML on the existing v5 episode playlist tables only in a separately reviewed least-privilege change. Preserve intended public reads. This is a separate remediation and must not be bundled silently into collection sync.
- Verify the exact grants, Data API exposure, and function privileges from catalog queries and Dashboard settings before accepting staging results.

## Proposed data model

### `private.cr_listener_collections`
- `id uuid primary key`
- `owner_id uuid not null references auth.users(id) on delete cascade`
- `name text not null` with trimmed non-empty and bounded length
- `revision bigint not null default 1` and positive
- `deleted_at timestamptz null` (tombstone)
- `created_at`, `updated_at` timestamps
- index on `(owner_id, updated_at desc)`; unique owner/id key for child ownership joins

### `private.cr_listener_collection_shows`
- `collection_id uuid not null` references collection with cascade
- `show_id uuid not null` references the verified podcast catalog key
- `position integer not null` with non-negative constraint
- `added_at timestamptz not null`
- primary key `(collection_id, show_id)`; unique `(collection_id, position)`
- Child RLS verifies ownership through the parent collection. Every reorder is applied atomically.

### `private.cr_listener_collection_operations`
- `owner_id uuid not null`
- `operation_id uuid not null` (stable client idempotency key)
- `request_hash text not null`
- `collection_id uuid not null`
- `response jsonb not null`
- `created_at timestamptz not null`
- primary key `(owner_id, operation_id)`
- Retention/cleanup must preserve the documented replay window; do not expire keys while clients may still retry.

The exact catalog foreign key and whether collection snapshots are stored in the operation ledger must be verified against current production catalog definitions before writing a deployable migration. This blueprint intentionally does not guess the show table key.

## Transaction algorithm

1. Require authenticated `auth.uid()`; validate protocol version, action, payload shape, size, and UUIDs.
2. Canonicalize the request and compute a server-side request hash. Reject a reused operation ID with a different hash.
3. Acquire a transaction-scoped advisory lock for (owner, operation ID), then check the operation ledger. Exact replay returns the original stored response without another mutation.
4. Lock the target collection row `FOR UPDATE`; verify owner and non-deleted state without revealing whether a foreign collection exists.
5. Compare `expectedRevision`. A mismatch returns a conflict snapshot and does not mutate or ledger an acknowledged operation.
6. Apply the validated mutation, maintain contiguous positions, increment revision once, and write the exact acknowledgement to the operation ledger in the same transaction.
7. For delete, set a tombstone. A stale edit against a tombstone is rejected. Restore creates a new collection UUID from an explicit user-selected snapshot.
8. Any exception rolls back item changes, revision changes, and ledger writes together.

## Edge Function hardening checklist

- Explicit OPTIONS/preflight and CORS allowlist; never reflect arbitrary Origin.
- Reject malformed/duplicate Authorization headers, missing bearer token, wrong method, and non-JSON content type.
- Enforce body bytes before parsing; reject oversized streamed bodies even when Content-Length is absent or false.
- Verify user with Supabase Auth; no authorization based on user_metadata or unverified JWT decoding.
- Use user-scoped client and preserve RLS. No service-role fallback path.
- Rate limit by authenticated user plus network source, with shared/managed storage; return 429 and Retry-After.
- Redact Authorization, cookies, payload text, and personal collection names from logs. Emit request ID, outcome class, latency, and non-sensitive owner pseudonymous identifier only if approved.
- Set explicit timeouts and bounded retries. Do not retry validation, authorization, or revision conflicts.
- Do not expose stack traces, Postgres details, internal identifiers, or cross-account existence.

## Staging verification gates

1. Create a disposable schema/database fixture on PostgreSQL 17 and run migration plus rollback tests.
2. Exercise two real Auth users in a staging environment only after explicit staging authorization. Verify collection, child, ledger, and RPC isolation.
3. Test forged owner IDs, invalid/expired tokens, malformed/oversized bodies, CORS rejection, rate limits, replay, reused-key mismatch, stale revision, tombstone, reorder collisions, interrupted transaction, and account switching.
4. Run concurrent independent sessions: same operation ID yields one mutation and one stable acknowledgement; different operations at the same revision yield one acknowledgement and one conflict.
5. Run load/soak, backup/restore, and rollback rehearsals; verify indexes and query plans at expected scale.
6. Review Supabase Advisors and catalog grants/RLS. Confirm Data API exposed schemas in Dashboard/Management API.
7. Require a separate explicit approval before any production migration, grant adjustment, Data API setting, secret, Edge Function deployment, or client activation.

## Rollback and release

- Deploy schema and RPC before the Edge Function; keep browser feature flag off.
- Roll back by disabling the endpoint/flag first, then applying a reviewed reverse migration only after preserving user data and operation history.
- Never drop sync data as an automatic rollback step. Export/backup and retention policy must be approved first.
- Enable a small staging cohort only after all gates pass. Production rollout requires its own approval and staged monitoring plan.

## Known blockers from Phase 3.58

- Production Data API exposed-schema configuration was not established from the read-only database session.
- Existing v5 playlist tables have excess anon DML grants despite RLS blocking anonymous writes under current policies; least-privilege cleanup needs separate review.
- The existing endpoint prototype lacks ingress byte limits, explicit OPTIONS/CORS handling, and shared rate limiting.
- Existing repository adapter is in-memory, not a cross-process database adapter.
- No real two-user staging test or load/restore test has been completed.

## Current result

**Blueprint complete; implementation remains NO-GO.** This phase adds design artifacts only. It does not create a Supabase migration, apply SQL, provision staging infrastructure, deploy an Edge Function, or activate browser sync.
