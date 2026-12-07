# Phase 3.6 — Notification Operations Dashboard

## Delivered

- `notification-operations.html` is an administrator-only dashboard linked from the existing Creator Studio administrator workbench.
- `assets/js/notification-operations.js` verifies the current session and active admin record before invoking the operations endpoint.
- `assets/css/notification-operations.css` provides responsive dark CrowRules operations styling.
- `supabase/functions/podcast-editorial-notification-operations/index.ts` verifies the bearer token with Supabase Auth, checks the active `cr_admins` record server-side, and returns aggregate-only queue metrics.

## Metrics

When the outbox migration exists and the endpoint is deployed, the dashboard reports queued, processing, sent, failed, and suppressed totals; events created and failures in the last 24 hours; oldest queued age; and oldest processing lease age.

No recipient identifiers, notification title/body, or raw error text is returned. The endpoint does not mutate the queue or invoke the delivery worker. Refresh is manual.

## Availability states

- If the outbox table is absent, the endpoint returns `migration_pending` and no metrics.
- If the Edge Function is not deployed or configured, the dashboard explains that live metrics are unavailable.
- The frontend also checks the active admin record, while the Edge Function independently repeats authorization using the verified bearer token and service-side admin lookup.

## Validation and production boundary

GitHub Actions type-checks both the notification worker and operations endpoint and runs source-contract tests for the authorization and aggregate-only response contract.

The Edge Function and migration remain source-only. Neither was deployed/applied. No service-role credentials or worker secrets were committed. No production schema, rows, grants, policies, or delivery settings were changed. Live dashboard metrics require a healthy isolated staging environment and deployment there first.
