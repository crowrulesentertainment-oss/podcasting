# Phase 3.63 — Shared Rate-Limiter Backend Architecture Decision

**Status:** design decision only; no backend provisioned  
**Decision:** PostgreSQL atomic quota enforcement for the first authenticated sync release, paired with an upstream ingress/IP limit. Redis-compatible storage is the scale-out option, not the initial dependency.

## Decision summary

CrowRules Podcasting already depends on Supabase Postgres for authenticated collection sync. The first release should avoid adding a separately operated service solely to count authenticated sync requests.

Use a narrowly scoped, atomic Postgres operation for the per-user quota. Prefer folding the quota check into the existing single-transaction collection-sync RPC so one authenticated sync request performs one database round trip and the quota decision cannot be separated from the operation transaction. If endpoint separation makes that impossible, a dedicated private-schema RPC is acceptable but adds a database round trip.

This is a quota/fairness control, **not** a perimeter defense. Postgres still receives and processes the request. Add an upstream gateway/WAF/CDN IP and request-rate limit before authentication to reduce abusive traffic before it reaches the function or database. Never treat the per-user Postgres counter as DDoS protection.

## Options compared

| Criterion | PostgreSQL atomic RPC | Redis-compatible shared store |
|---|---|---|
| Shared across function instances | Yes, when all instances use the same database transaction | Yes, when all instances use the same shared service |
| Atomic fixed-window counter | Conditional upsert in one statement | Atomic script/function combining increment and first-write expiry |
| Additional service | No | Yes |
| Per-request latency | Database transaction; can share the sync transaction | Usually low-latency network operation, plus a separate service hop |
| Operational burden | Schema, grants, cleanup, database contention monitoring | Provisioning, credentials, network, persistence/eviction policy, monitoring |
| Failure mode | Fail closed for sync writes; database is already required | Fail closed for sync writes; independent outage can block requests |
| Protects Postgres from request floods | No | Not by itself; only if called before Postgres and paired with ingress controls |
| Best fit | Initial authenticated sync quota | Higher throughput or a need to shield Postgres with a fast pre-database check |

Redis commands must be implemented atomically (for example, a single server-side script that increments and sets expiry only on first creation). A separate INCR followed by EXPIRE is not acceptable because a crash between commands can leave a permanent key. The Redis key must use a stable opaque principal identifier and route/limit namespace, never an email address or raw bearer token.

## Recommended request path

1. An upstream gateway/WAF/CDN applies coarse IP and request-rate controls before the request reaches the Edge Function. This limit is independent of authenticated per-user quota.
2. The endpoint enforces method, exact-origin CORS, body-byte limit, and bearer authentication as established in Phase 3.61.
3. The verified Supabase identity is used; never accept a user ID from the request body or editable user metadata.
4. The authenticated sync transaction obtains the per-user quota atomically in Postgres, then performs ownership, idempotency, revision, and collection mutation checks in that same transaction.
5. If the quota is exhausted, return 429 with a server-calculated retry duration. Do not perform collection mutation.
6. If the database/limiter cannot make a reliable decision, fail closed with a generic retryable 503. Do not silently fall back to an unshared in-memory counter.
7. Record only bounded operational metrics (decision, route class, latency, failure category); do not log tokens, emails, collection content, or raw principal IDs.

## PostgreSQL implementation contract (design sketch, not executable migration)

Proposed table in the non-exposed `private` schema:

- `principal_id uuid` — derived from verified `auth.uid()`, not supplied by client.
- `bucket_key text` — allowlisted route/operation class, not arbitrary client input.
- `window_start timestamptz` — derived from database time and a fixed window duration.
- `request_count integer` — bounded positive counter.
- Primary key: (`principal_id`, `bucket_key`, `window_start`).

The quota decision uses a single conditional upsert. Conceptually:

    INSERT INTO private.cr_listener_rate_limit_buckets
      (principal_id, bucket_key, window_start, request_count)
    VALUES
      (auth.uid(), p_bucket_key, p_window_start, 1)
    ON CONFLICT (principal_id, bucket_key, window_start)
    DO UPDATE
      SET request_count = private.cr_listener_rate_limit_buckets.request_count + 1
      WHERE private.cr_listener_rate_limit_buckets.request_count < p_limit
    RETURNING request_count;

A returned row means allowed. No returned row means the quota is exhausted; calculate retry time from the server-side window boundary. Validate bucket key and limits against server-owned allowlists/configuration. The exact SQL and transaction integration must be implemented and concurrency-tested against disposable PostgreSQL before staging.

Security requirements:

- Keep the table in a non-exposed schema; enable RLS as defense in depth.
- Use `SECURITY INVOKER` for the caller-facing operation where feasible; derive principal from `auth.uid()`.
- Revoke default `PUBLIC`/anon execution and grant only the intended authenticated role or narrowly scoped server caller.
- Do not use service-role credentials in the browser or as a shortcut around RLS.
- Do not authorize based on `user_metadata`.
- Ensure quota and collection mutation are in one transaction; rollback must restore both.
- Use database time, bounded route keys, integer bounds, and a documented policy for trusted system/admin calls.

## Retention and capacity

A fixed-window design creates at most one row per active principal, route class, and window. Keep the route-key vocabulary small and fixed. Delete expired rows in bounded batches using a scheduled maintenance process; do not run an unbounded table delete on every request. Monitor table size, cleanup lag, lock waits, database connections, quota denials, and 503s. Establish a hard storage/retention budget before staging.

Do not create a cron job, table, RPC, secret, or hosted resource in this design phase. The actual cleanup scheduler and exact retention interval remain implementation decisions for a separately approved staging task.

## When to move to Redis

Reconsider a Redis-compatible shared store when measured evidence shows one or more of the following:

- quota writes create material database contention or connection pressure;
- sync traffic is high enough that quota accounting should be served outside Postgres;
- an upstream shared limiter must reject abusive requests before they reach Postgres;
- the project already has an approved, reliable Redis-compatible service with acceptable cost and operational ownership.

A migration to Redis must preserve atomic increment/expiry, verified-principal keying, fixed-window semantics, fail-closed behavior, bounded TTL, retry timing, observability, and a deliberate dual-write/cutover or shadow-comparison plan. Do not run two independently authoritative counters during a cutover.

## Staging verification gates

Before any staging deployment:

- implement the SQL against disposable PostgreSQL and test concurrent sessions, exact limit boundary, simultaneous final-slot race, window rollover, transaction rollback, account isolation, and bounded cleanup;
- test two authenticated users through real Supabase Auth in an approved staging project;
- verify function grants, private schema exposure, RLS, and function search path;
- load-test quota contention and database connection pressure;
- test database outage, maintenance lag, and retry responses;
- verify upstream IP limiting independently of per-user limiting;
- document dashboards, alerts, retention, rollback, and owner for operations.

## Release decision

**NO-GO for production.** This phase selects an architecture; it does not implement or provision it. No production schema, RLS, grants, Auth settings, Data API settings, Edge Functions, secrets, rate-limit service, or application activation were changed. Staging implementation requires a separate explicit approval.
