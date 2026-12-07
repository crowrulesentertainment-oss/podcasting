# Phase 3.2 — Notification Delivery Infrastructure & Monitoring

## Live schema validation completed (read-only)

Validated against the connected Supabase project without applying schema changes:

- `podcast_episode_editorial_reviews`: required review identifiers, recipient fields, status and timestamps exist. The status constraint includes `pending`, `in_review`, `approved`, `revision_requested`, and `rejected`.
- `cr_creator_notification_preferences`: owner key is `creator_id`; fields include `in_app_enabled` and `publishing_enabled`.
- `podcast_creator_notifications`: supports `user_id`, nullable `podcast_id`, `episode_id`, `notification_type`, title/message/action URL and JSONB metadata.
- Existing notification type CHECK allows `follower`, `subscriber`, `milestone`, `revenue`, `publishing`, `distribution`, and `system`; it does **not** allow custom `editorial_*` values.
- Preferences and notification rows are owner-scoped. Editorial review access remains governed by current creator/admin policies.

## Source corrections

- Split the invalid combined `AFTER INSERT OR UPDATE OF ...` trigger into separate INSERT and targeted UPDATE triggers.
- Reworked the trigger function to enqueue reviewer assignment and submitter decision events independently, including when an administrator changes reviewer and status in the same update.
- Revoked direct API execution of the trigger function from `PUBLIC`, `anon`, and `authenticated` after trigger creation.
- Worker recovers `processing` rows with leases older than 10 minutes.
- Worker resolves the episode's `podcast_id` before notification insertion.
- Worker writes the existing allowed `publishing` notification type and records the precise editorial event in metadata.
- Existing outbox ID and dedupe-key metadata lookup protects against duplicate in-app notifications after a worker crash/retry.
- Worker remains service-role-only server-side and requires the shared secret header.

## Monitoring

- Administrator operations panel shows migration/worker deployment readiness, notification type compatibility, and email/push state.
- It does not claim queue depth or delivery success while the outbox table and worker are not deployed.

## Not activated

- Migration is not applied.
- Edge Function is not deployed.
- No secrets, cron schedule, email provider, push delivery, or production settings are configured.
- No production rows, schema, RLS, grants, or existing data were changed.
- No actual notifications were sent.

## Tests still required before activation

1. Apply migration only to a staging project and verify trigger creation.
2. Test insert, reviewer assignment/reassignment, revision, approval, rejection, and simultaneous reviewer/status updates.
3. Test two workers claiming the same batch and expired lease recovery.
4. Test failure/retry/terminal failure and notification deduplication.
5. Test preference-disabled and missing-preference behavior.
6. Run signed-in creator, reviewer, and administrator RLS/privacy tests.
7. Compile and deploy the Edge Function to staging; inspect logs before any production approval.
