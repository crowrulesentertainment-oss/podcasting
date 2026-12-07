# Phase 3.62 — Shared Rate-Limiter Simulation

## Scope

Added a deterministic fixed-window limiter prototype backed by a shared in-memory atomic store. Multiple endpoint instances can receive the same limiter adapter and therefore share one principal quota within the same JavaScript runtime.

This is a simulation and interface exercise, not a distributed service. It makes no network calls, stores no persistent user data, and is not wired to production.

## Behavior

- Keys are namespaced and derived from the verified principal ID supplied by the endpoint.
- Each fixed window permits up to the configured number of requests.
- Concurrent calls use a synchronous store mutation so one JavaScript isolate cannot interleave the quota check and increment.
- Denials include the exact remaining window duration for HTTP 429 / Retry-After mapping.
- Window boundaries reset quota deterministically.
- Explicit pruning removes expired keys; active keys are never evicted to make room.
- Capacity exhaustion and adapter errors fail closed. The endpoint already maps limiter exceptions to a generic retryable 503 without calling the repository.
- Separate principals and namespaces have separate buckets.

## Important distribution boundary

Sharing a JavaScript object across handlers in one isolate does **not** make it shared across Edge Function instances, regions, restarts, or deployments. The prototype is not durable and is not suitable as a production rate limiter.

A production adapter must provide a shared atomic operation across all instances, with a well-defined time source, atomic increment/window semantics, bounded key retention, failure behavior, and monitoring. Candidate backends include a Redis-compatible service or a narrowly scoped database RPC; selection and provisioning are not part of this phase.

## Tests

Phase 3.62 tests cover:
- two independent endpoint instances consuming one shared principal quota;
- 40 concurrent calls with exactly seven allowed against a limit of seven;
- principal and namespace isolation;
- fixed-window reset and precise retry countdown;
- multiple handlers sharing one quota before repository mutation;
- expiry pruning without resetting current-window usage;
- fail-closed capacity exhaustion;
- invalid configuration and missing principal rejection;
- generic 503 behavior on limiter outage.

## Release status

**NO-GO for production use.** No real shared service was provisioned, no credentials were added, no Edge Function was deployed, and no Supabase schema/RLS/grants or production settings were changed. A separate staging phase must implement and load-test an actual atomic shared backend before production approval.
