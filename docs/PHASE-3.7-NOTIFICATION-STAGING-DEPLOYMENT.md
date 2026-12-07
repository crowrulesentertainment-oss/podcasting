# Phase 3.7 — Notification Staging Deployment & End-to-End Validation

## Outcome: staging deployment blocked by environment readiness

The source and test assets are ready for a staging attempt, but no safe staging database is currently available. Do not use the default Supabase branch: it is the live production project. The existing development branch `podcasting-stripe-test` reports `MIGRATIONS_FAILED` and must not be treated as a test environment.

Read-only checks on the connected Supabase project found:

- Branch `main` is the default production project (`cevylpnoexugwgygvtgu`), with status `FUNCTIONS_DEPLOYED` and preview database status `ACTIVE_HEALTHY`.
- Branch `podcasting-stripe-test` has project ref `edvbmvfbujwicfvhkccx`, but branch status is `MIGRATIONS_FAILED`.
- The production migration history does not contain the editorial notification outbox migration.
- Neither `podcast-editorial-notification-worker` nor `podcast-editorial-notification-operations` is deployed in the connected project.
- No production migration or function was changed during this assessment.

A new Supabase development branch may incur hourly compute charges. The connected account's organization ID and an explicit cost confirmation are required before provisioning. No branch was created.

## Staging deployment sequence

Once a healthy isolated staging branch is approved and available:

1. Confirm the staging project ref is distinct from production and the branch reports healthy.
2. Verify the branch's inherited migration history and required podcast tables. Do not assume the branch is clean merely because it is new.
3. Review the Phase 2.9 migration against the current staging schema.
4. Apply `20261207000100_podcast_editorial_notification_outbox.sql` to staging only.
5. Run `supabase/tests/phase-3.3-staging-preflight.sql` with `ON_ERROR_STOP=1`.
6. Run `supabase/tests/phase-3.4-editorial-trigger-integration.sql` using disposable staging-only review and reviewer IDs.
7. Configure a staging-only `PODCAST_EDITORIAL_WORKER_SECRET` in Supabase secrets. Never store it in GitHub source or browser configuration.
8. Deploy `podcast-editorial-notification-worker` with JWT verification disabled only because the handler performs its own shared-secret authentication. Restrict access with the strong staging secret.
9. Deploy `podcast-editorial-notification-operations` with JWT verification enabled; the handler additionally validates the bearer token and active `cr_admins` record.
10. Run the worker method/authentication, concurrent claim, stale lease, retry, dedupe, preference suppression, and owner-isolation scenarios from Phase 3.4.
11. Open the operations dashboard using an active staging administrator and compare each aggregate metric to direct read-only SQL counts.
12. Save logs, test evidence, function versions, and a staging readiness report before considering any production request.

## Required staging acceptance checks

- Outbox RLS is enabled and direct API-role table access is absent.
- Only the service role can operate the outbox.
- The trigger function is not directly executable by anon/authenticated roles.
- INSERT, assignment, reassignment, resubmission, and decision events create the expected deduplicated outbox rows.
- Concurrent worker invocations cannot complete or retry a job after losing its lease token.
- Stale processing leases recover; the fifth claimed attempt reaches the terminal retry state.
- Existing notification preferences are respected; the product decision for missing preference rows is explicitly confirmed.
- Dashboard totals match database counts and return no recipient identifiers or message content.
- Non-admin dashboard requests are denied; creators cannot read other users' notifications.
- Email and push remain disabled; no production jobs are processed.

## Current gate

**Blocked — isolated staging environment not available.**

The existing failed branch is not safe for deployment. Creating a new branch can incur hourly compute charges and requires the organization ID plus explicit cost approval. Until a healthy staging project exists, the migration, worker, and operations endpoint remain source-only. No staging secrets, scheduled worker, or live notification sends have been configured.

## Existing test assets

- `supabase/tests/phase-3.3-staging-preflight.sql`
- `supabase/tests/phase-3.4-editorial-trigger-integration.sql`
- `docs/PHASE-3.4-EDITORIAL-NOTIFICATION-STAGING-INTEGRATION.md`
- `docs/PHASE-3.5-NOTIFICATION-WORKER-RELIABILITY.md`
- `docs/PHASE-3.6-NOTIFICATION-OPERATIONS-DASHBOARD.md`
