# Phase 3.179 — Queue Reconciliation and Conflict Resolution

## Purpose
Adds explicit, fail-closed state transitions for uncertain server outcomes and playlist revision conflicts. It does not implement or assume a server reconciliation endpoint.

## Uncertain operations
- An operation remains `uncertain` until an application integration obtains a trusted, authoritative server result.
- The queue accepts a reconciliation result only when the caller marks it authoritative and supplies the exact operation ID and exact original operation payload.
- `unknown` leaves the record uncertain and never makes it eligible for delivery.
- `not_committed` requeues the exact original payload and operation ID. Server idempotency remains required.
- `committed` acknowledges the operation only with a valid canonical playlist ID and positive server revision; playlist identity must match for non-create actions.
- Wrong-account, non-authoritative, mismatched-operation, or malformed results fail closed.

**Critical integration contract:** the boolean `authoritative: true` is a trust boundary assertion by the caller, not cryptographic proof. The production integration must obtain it only from a separately reviewed authenticated server status contract or a documented idempotent replay response. No such endpoint is implemented in this phase.

## Conflict resolution
- A revision conflict blocks later queued operations for the same playlist.
- There is no silent rebase or automatic expected_revision update.
- The only implemented resolution is explicit `discard_dependents`, which retires those blocked operations as `discarded` for auditability.
- New work can be queued against the current server revision only after the user/application has reviewed the authoritative snapshot and supplies a fresh operation ID and correct revision.
- An attempted implicit rebase is rejected.

## Verification
Run `deno test supabase/tests/phase-3.179-reconciliation-conflict.test.ts`.
Synthetic tests cover unknown, non-authoritative, mismatched, wrong-account, confirmed-not-committed, confirmed-committed, invalid playlist identity, blocked dependents, explicit discard, and fresh revision-based work.

## Safety boundary
No Supabase endpoint, RPC, schema, migration, RLS, grant, production credential, or Listener Studio integration is changed. No production synchronization is activated. The in-memory tests use synthetic IDs only.
