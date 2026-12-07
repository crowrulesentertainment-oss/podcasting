# Phase 3.4 — Editorial Notification Staging Integration

## Environment assessment

Read-only inspection found no healthy dedicated staging environment currently available:

- The connected production project has no Phase 2.9 outbox migration or outbox table.
- The existing Supabase development branch named `podcasting-stripe-test` reports `MIGRATIONS_FAILED`; it is not safe to treat it as a staging database.
- The default branch is the production project. No new Supabase branch was created because branch provisioning can incur charges and requires cost confirmation.
- The editorial notification worker is not deployed.

No production schema, rows, functions, or secrets were changed.

## Integration test asset

`supabase/tests/phase-3.4-editorial-trigger-integration.sql` is a transactional psql test for a disposable staging review fixture. It requires a valid staging review ID and a second staging reviewer account. It creates a second review to test the INSERT trigger, then exercises assignment, resubmission, revision-request, approval, rejection, and unchanged-update behavior on a fresh disposable review fixture. It asserts that the fixture has no pre-existing outbox events and rolls back all review and outbox changes.

Example (replace placeholders with staging-only IDs):

```sh
psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -v review_id="STAGING_REVIEW_UUID" \
  -v reviewer_b="STAGING_REVIEWER_UUID" \
  -f supabase/tests/phase-3.4-editorial-trigger-integration.sql
```

The fixture row must be disposable and must belong to the staging database. The reviewer UUID must exist in staging `auth.users` and differ from the review submitter. Do not run this test against production.

## Worker staging scenarios

After applying the migration and deploying the worker to staging only:

1. Send a GET request; expect HTTP 405.
2. Send POST with a missing or incorrect `x-crowrules-editorial-secret`; expect HTTP 401.
3. Send POST with the correct staging secret; inspect bounded response counts.
4. Create multiple queued staging outbox events and invoke two worker requests concurrently. Verify each outbox row is claimed once and only one matching notification exists.
5. Set one fixture row to `processing` with `locked_at` older than 10 minutes; invoke the worker and verify recovery.
6. Force a transient preference lookup or notification insert failure; verify retry delay, attempts, and terminal failure at five attempts.
7. Simulate interruption after notification insertion but before outbox completion; rerun and verify metadata deduplication prevents a second notification.
8. Disable `in_app_enabled` or `publishing_enabled`; verify the outbox row becomes `suppressed` and no notification is inserted.
9. Verify missing preference behavior against the agreed product default before release.
10. Run creator, reviewer, and administrator sessions to verify owner-only notification/preferences access and no direct API access to the outbox.

## Important implementation note

The SQL trigger integration test verifies actual trigger behavior only after the migration is installed in staging. It does not test Edge Function concurrency, network failures, service-role behavior, or RLS under distinct JWT identities. Those remain separate staging checks.

## Production safety

No staging project was provisioned, no migration was applied, no Edge Function was deployed, no worker secret or schedule was created, and no email or push delivery was enabled.
