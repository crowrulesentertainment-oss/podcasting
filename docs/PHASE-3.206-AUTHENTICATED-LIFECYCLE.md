# Phase 3.206 — Isolated Authentication Lifecycle Adapter

## Scope

Adds one composition owner for the authenticated queue runtime, cross-tab invalidation coordinator, and bounded Auth recovery helper. The adapter is a prototype only. It is not imported by Listener Studio, does not connect to Supabase in tests, and hard-disables queue synchronization.

## Composition contract

- A single factory owns the runtime, cross-tab coordinator, retry helper, and teardown.
- The wrapped Auth client delegates identity reads to the supplied `auth.getUser()`; callback payloads never establish identity.
- Failed/throwing Auth verification schedules bounded retry. The retry callback emits only a local Auth event signal; the runtime then independently calls `getUser()`.
- Successful verification resets retry state. Sign-out stops pending retries; account/session invalidation resets the retry coordinator.
- Diagnostics storage failures return a locked, zero-count result with a neutral reason; no stale counts or record contents are exposed.
- `close()` stops retries, closes the coordinator, unsubscribes Auth, and clears runtime identity.
- Synchronization remains hard-disabled even if a caller supplies `featureEnabled: true`.

## Validation

The Node synthetic harness checks initial identity verification, account switching, retry after one transient Auth failure, fresh identity verification after retry, storage failure handling, and teardown. All UUIDs, Auth results, queue records, scheduling, and channel behavior are synthetic.

## Limitations

This does not prove actual Supabase token refresh/revocation, server-side RLS, real application DOM integration, multi-device behavior, or assistive-technology behavior. It is not a production readiness or activation approval. The Phase 3.201 browser suite has an intermittent Firefox account-switch failure on the latest docs-only commit; Phase 3.202, 3.203, 3.204, and Pages passed on that commit. The new adapter has its own deterministic test and browser coverage must be evaluated separately.

## Safety boundary

No production Supabase calls, database writes, schema changes, grants, RLS changes, user-data access, Listener Studio integration, or queue synchronization were performed.
