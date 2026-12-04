# Phase 2.25 — Team Activity Feed, @Mentions & Notification Preferences

## Implemented on the development branch

Phase 2.25 extends the Phase 2.24 team communication foundation with:

- A podcast-scoped activity feed combining task events and task comments, with a bounded page size and stable timestamp/activity-ID cursor.
- Server-resolved team-member picker data and structured comment mentions. The RPC validates each target against current podcast membership, deduplicates targets, ignores self-mentions, and limits mentions to 20 per comment.
- In-app mention notifications that respect the recipient's mention preference.
- Private per-user notification preferences for task assignment, reassignment, status changes, and comment mentions. Missing preference rows default to enabled.
- A backward-compatible two-argument comment RPC; the new UI uses a separate mention-aware RPC.
- Creator Studio panels for activity, mention selection, and notification preferences.

## Database and security

Draft SQL:
- `supabase/drafts/20261203_phase_2_25_team_activity.sql`
- `supabase/drafts/20261203_phase_2_25_team_activity.rollback.sql`
- `supabase/drafts/20261203_phase_2_25_team_activity.regression.sql`

The new preference and mention tables are in the private schema, have RLS enabled, and have no direct client grants. RPCs are SECURITY DEFINER, owned by postgres, use `search_path=pg_catalog`, and are executable only by authenticated users. Membership is checked server-side; raw task-event details are never returned by the activity feed.

Notification preferences affect future notification generation only. They do not delete existing notifications or change activity history. No email, SMS, push, realtime subscription, or paid service is enabled.

## Verification

The PostgreSQL integration workflow now applies the Phase 2.25 draft, checks ACLs and RLS, runs regression tests for defaults, preference updates, mention validation, notification suppression, activity projections, and outsider denial, then rolls back Phase 2.25 before the base draft objects.

Playwright coverage includes the activity panel, notification preference controls, and mention picker. CI status must be checked on the latest branch commit before describing these tests as passing.

## Activation gate

All SQL remains unapplied to the connected production Supabase project. The work is development-branch code only. Production activation still requires separate approval after review and successful disposable-environment testing.
