# Phase 3.3 — Notification Quality Assurance & Staging Test Suite

## Current environment finding

Read-only inspection of the connected Supabase project confirms:

- The Phase 2.9 outbox migration is not in migration history.
- `public.podcast_editorial_notification_outbox` does not exist.
- Neither editorial outbox trigger exists.
- `podcast-editorial-notification-worker` is not deployed.
- The live notification type constraint permits `publishing`, not `editorial_*`.
- Existing creator notification rows are owner-readable; creator preferences are owner-managed.

No production data or schema was changed.

## Test assets

- `supabase/tests/phase-3.3-notification-contract.test.ts`: offline Deno source-contract tests for trigger syntax/coverage, API privilege revocation, worker authentication, atomic job claiming, lease recovery, retries, deduplication, and notification-type compatibility.
- `supabase/tests/phase-3.3-staging-preflight.sql`: read-only staging database assertions for the installed outbox schema, triggers, RLS, API role restrictions, trigger-function execute privileges, and notification type constraint.

## Run the source-contract suite

From the repository root with Deno installed:

```sh
deno test --allow-read supabase/tests/phase-3.3-notification-contract.test.ts
```

The test reads repository source only. It does not connect to Supabase or mutate data.

## Run the staging preflight

After applying the Phase 2.9 migration to a dedicated staging project only, run:

```sh
psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.3-staging-preflight.sql
```

This script is read-only. It creates no fixture users, episodes, review rows, notifications, or schema objects.

## Required staging integration scenarios

Use dedicated staging accounts and test episodes. Do not use production accounts or real listener data.

1. Insert a review with an assigned reviewer; expect one reviewer submission event.
2. Change reviewer; expect one assignment event for the new reviewer.
3. Change reviewer and status in one update; expect both independent events.
4. Increment submitted version; expect a resubmission event for the assigned reviewer.
5. Transition to revision requested, approved, and rejected in separate fixture runs; expect one submitter event per transition.
6. Repeat unchanged updates; expect no additional event.
7. Run two workers concurrently; a job should be claimed by only one worker.
8. Simulate a stale processing lease; expect recovery to queued.
9. Force transient errors; verify exponential retry and terminal failure at the configured attempt limit.
10. Simulate worker interruption after notification insert; reprocessing should find the outbox ID in metadata and not insert a second notification.
11. Disable in-app or publishing preference; expect suppression.
12. Test missing preference row behavior explicitly against the agreed product default.
13. Verify creator, reviewer, and admin sessions cannot read another user's notifications or preferences and cannot directly access the outbox.
14. Verify missing/wrong secret, GET, and unconfigured worker return safe error responses.

## Important implementation observations

- Source-contract tests are not a substitute for PostgreSQL trigger execution or real two-worker integration tests.
- The current worker treats a missing preference row as enabled (the table defaults new preference rows to enabled). Confirm that is the desired behavior in staging.
- The worker's retry helper increments the persisted attempt count during claim; the retry helper uses the pre-claim job snapshot to decide terminal status. Confirm the fifth claimed attempt becomes terminal in staging.
- Lease recovery currently requeues stale processing rows before selecting jobs. Validate concurrency and long-running job behavior before scheduling the worker.
- Email and push remain explicitly out of scope.

## Not activated

No migration applied, Edge Function deployed, secret configured, schedule created, email or push sent, or production setting changed.
