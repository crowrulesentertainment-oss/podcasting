# Phase 2.25 — Team Activity Feed, @Mentions & Notification Preferences

## Scope and delivery gate

This phase defines the additive contract for extending the Phase 2.24 team communication center. It is intentionally a design/implementation gate, not a claim that these features are active. No production database changes, notification delivery, or realtime subscriptions are enabled.

## Existing foundation verified

- Private task records and immutable task event history.
- Private task discussion comments.
- Recipient-scoped in-app notifications for assignment, reassignment, and status changes.
- Authenticated RPC access, current-team membership checks, bounded inboxes, and recipient-only read state.
- PostgreSQL and Playwright CI passed for Phase 2.24 at commit `16f1254fe1d94b208c7cfe46b21b03c59e21118a`.

## Proposed feature contracts

### 1. Team activity feed

A read-only, episode/podcast-scoped feed should combine task events and task comments. The RPC must:
- Require an authenticated current podcast team member.
- Return an explicit projection only: event/comment ID, type, actor ID, task ID/title, safe display text, and timestamp.
- Never return the raw `details` JSON from the private task event log.
- Enforce a bounded page size (maximum 50) and stable cursor ordering by timestamp plus ID.
- Exclude deleted tasks automatically through the task foreign key cascade.
- Avoid exposing draft bodies, episode transcripts, emails, or unrelated member profile data.

### 2. @Mentions in task discussions

Mentions must be explicit structured references, not client-parsed free-form user IDs:
- The comment RPC accepts a bounded array of target user UUIDs.
- The database verifies every target is a current member of the task's podcast team using the existing membership helper.
- The comment and mention rows are inserted atomically.
- Duplicate targets and self-mentions are removed/rejected deterministically.
- A mention notification is generated only for verified targets and respects the recipient's mention preference.
- The UI must offer a team-member picker and render comment text as text nodes (never HTML).

### 3. Notification preferences

Use a private per-user preference row with safe defaults enabled for:
- Task assigned.
- Task reassigned.
- Task status changed.
- Comment mention.

The user can read and update only their own preferences through narrow authenticated RPCs. Missing preference rows mean all categories remain enabled. Preference changes must not delete existing notifications or alter read state.

### 4. Notification and activity behavior

- Existing notification event types remain backward-compatible.
- New mention notifications use a bounded message and point to the relevant task.
- The activity feed is independent of notification preferences; preferences control inbox generation, not the underlying team activity history.
- No email, SMS, push, external webhooks, or background workers are part of this phase.
- No Realtime channel is enabled; clients refresh through the existing page/workspace lifecycle.

## Security and database implementation requirements

- All new tables remain in the unexposed `private` schema with RLS enabled and no direct client grants.
- All public RPCs are SECURITY DEFINER only where needed for the existing private-schema access model; each must pin `search_path=pg_catalog`, explicitly check `auth.uid()`, and enforce team/recipient ownership.
- Function owners must be `postgres`; revoke execution from PUBLIC and anon, then grant only to authenticated.
- Do not trust `user_metadata` for membership or authorization.
- Use explicit result projections; never return private event payloads or raw profile data.
- Keep all SQL in `supabase/drafts/`, with matching rollback and transactional regression coverage.
- Add ACL assertions for function execute grants, owner/search_path, private table RLS, and absence of direct grants.
- Add tests for non-member denial, invalid mention targets, duplicate/self mention handling, preference defaults/updates, notification suppression, and activity cursor pagination.

## UI acceptance criteria

- A podcast team activity panel shows newest activity with a clear event type and timestamp.
- Older activity loads using a stable cursor without duplicating entries.
- Comment composer supports selecting one or more current team members to mention.
- Mentioned members receive in-app notifications only when their mention preference is enabled.
- A notification preferences panel exposes the four categories and saves with clear success/error feedback.
- Existing Phase 2.24 task discussions and notification inbox continue to work unchanged.
- Browser tests cover desktop and mobile layout, member picker keyboard access, notification preference toggles, and safe plain-text rendering.

## Activation gate

This work must not be activated against the connected production Supabase project until the user separately approves:
1. Applying the reviewed migration to a disposable Supabase environment.
2. Passing PostgreSQL migration, ACL, rollback, and regression tests there.
3. Passing Creator Studio browser tests.
4. Reviewing the exact production migration and rollback diff.

Until then, Phase 2.24 remains the latest implemented and CI-verified feature set.