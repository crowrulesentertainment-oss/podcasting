# Phase 3.120 — Client-Side Retry and Recovery Policy

**Branch:** `main`  
**Status:** Prototype implementation and deterministic contract tests  
**Production decision:** **NO-GO — not deployed**

## Policy

The in-memory collection sync client now applies bounded exponential backoff to retryable failures:

- Default policy: 1 second base, 30 second maximum, 5 attempts.
- Exponential delay is jittered between 80% and 120% to reduce synchronized retries.
- A server-provided retry-after hint is honored but capped at the configured maximum.
- A pending operation is not sent before its persisted `nextAttemptAt`.
- A retryable result stops the ordered queue flush; later operations are not sent ahead of the failed operation.
- No timers, background tasks, or automatic flush scheduling are created. The caller must explicitly invoke `flush`.

## Exhaustion and recovery

After the configured number of failed attempts, the item is marked `failed` with `failureKind: retry_exhausted`. The explicit `retryFailed(operationId)` method:

- accepts only exhausted retryable operations;
- rejects permanent failures and conflicts;
- resets the attempt budget and backoff deadline;
- preserves the original operation ID/idempotency key and payload.

This is safe for an uncertain network outcome because the server-side idempotency contract receives the same operation ID. If the request actually committed before the connection failed, the server can replay its recorded acknowledgement. Conflicts continue through the separate explicit conflict-resolution workflow.

## Persistence

The retry deadline is part of the queue snapshot. Restored legacy snapshots without `nextAttemptAt` receive an immediate eligibility deadline; existing attempt count and delay metadata are preserved. Conflict replacement operations start with a clean retry state.

## Verification

Deterministic Deno tests cover:
- exponential delay and maximum cap;
- refusing sends before the deadline;
- attempt exhaustion;
- explicit retry preserving the operation ID;
- permanent/conflict exclusion from transient retry;
- server retry-after capping;
- legacy snapshot compatibility.

## Boundaries

- This module remains a prototype and is not imported by production Listener Studio.
- It does not schedule retries or perform network activity itself.
- Browser clock changes, multi-tab scheduling, and real transport Retry-After parsing need browser/integration verification.
- No production Supabase schema, grants, RLS, migrations, Edge Functions, secrets, or production UI were changed.
