# Phase 2.9 — Editorial Event Automation & Secure Delivery

## Repository implementation

This phase prepares a server-side event outbox and an in-app delivery worker. It is source-only: the SQL migration is not applied and the Edge Function is not deployed.

### Event model
- New review submitted (only if a reviewer is already assigned).
- Reviewer assigned or reassigned.
- Revision requested.
- Review approved.
- Review rejected.

### Safety model
- Trigger creates private outbox events; it does not send email.
- Unique dedupe key prevents duplicate event enqueue on repeated writes.
- Outbox table has RLS enabled and no anon/authenticated grants; service role only.
- Worker requires a dedicated secret header and service role key stored only as server secrets.
- Worker writes only to the existing recipient-owned `podcast_creator_notifications` table.
- Worker checks notification metadata for an existing outbox ID before insert, supporting idempotent retry after an interrupted run.
- Retry backoff is bounded; terminal failures are recorded.
- No browser service-role credentials.

## Existing infrastructure discovery
- Supabase already has an active `podcast-notification-email-worker` function. It processes a different legacy live-notification queue and uses Gmail OAuth. It is not wired to the editorial review table.
- `podcasting-admin-email-center` is an administrator-gated campaign tool, not an editorial event dispatcher.
- The existing `cr_create_creator_notification` RPC is not an editorial event trigger.
- The editorial review table already has an administrator audit trigger. The proposed trigger is separate and should be regression-tested with it.

## Files
- `supabase/migrations/20261207000100_podcast_editorial_notification_outbox.sql`
- `supabase/functions/podcast-editorial-notification-worker/index.ts`

## Not activated
- Migration has not been applied to Supabase.
- Edge Function has not been deployed.
- No worker secret has been created.
- No scheduled invocation has been configured.
- No email or push delivery has been enabled.
- No existing Edge Function has been modified.

## Required before staging or production activation
1. Review actual table constraints and confirm `podcast_episodes.id` and review identifiers.
2. Validate trigger behavior for submit, assignment, revision, approval, rejection, and repeated updates.
3. Add lease recovery for abandoned `processing` jobs before scheduling frequent runs.
4. Test two-worker concurrency and retry idempotency.
5. Confirm recipient preferences are applied consistently.
6. Run multi-account RLS and privacy tests.
7. Add server-side email dispatch only as a separate approved extension.
