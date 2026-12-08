# Phase 3.175 — Offline Queue Recovery

## Scope
An isolated deterministic state machine models durable queue records, account ownership, ordered per-playlist delivery, worker leases, uncertain transport outcomes, and conflict pauses.

## State model
- queued: eligible when no earlier non-terminal operation exists for that playlist.
- claimed: held by one worker under a time-limited lease.
- uncertain: transport did not establish whether the server committed. Never automatically retried; explicit account-verified retry preserves the original operation UUID and exact payload.
- acknowledged: server acknowledgement recorded with canonical playlist ID and revision.
- conflict: server revision conflict recorded with its snapshot.
- blocked: later queued operation on the same playlist paused because an earlier operation conflicted.

Expired claims return to queued. A stale lease token cannot complete a reclaimed claim. A lease cannot prevent an already in-flight request from reaching the server; server-side idempotency remains mandatory.

## Store boundary
The queue depends on atomic store.transact(callback). A real IndexedDB adapter must serialize transactions and commit durably across tabs before browser use. The included memory store is test-only and does not survive reloads or coordinate real tabs.

## Account and safety boundary
Every list, claim, retry, and record is scoped to the currently verified account ID. The account ID is local routing metadata only and is never added to the server operation envelope. The Phase 3.174 sender must still verify the current Supabase session immediately before network invocation.

No browser globals, IndexedDB integration, service worker, retry scheduler, Listener Studio writer replacement, Supabase RPC, production schema change, or production activation is included. Tests use synthetic UUIDs and local state only.

## Verification
Run: deno test supabase/tests/phase-3.175-offline-queue-recovery.test.ts

Coverage: account isolation, duplicate operation identity, concurrent claims, per-playlist ordering, lease expiry/reclamation, stale-token rejection, uncertain-outcome recovery, and conflict blocking.

## Remaining gates
Before browser integration: implement and test a durable IndexedDB adapter; validate real cross-tab behavior; reconcile uncertain operations through a server-supported operation-status contract or documented idempotent replay; verify account changes and logout; perform manual accessibility and device testing. Keep feature activation off until separately approved.
