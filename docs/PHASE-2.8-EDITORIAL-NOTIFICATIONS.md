# Phase 2.8 — Editorial Notification Preferences & Inbox

## Delivered on main

- Added a Creator Studio notification preferences panel backed by the existing `cr_creator_notification_preferences` table.
- Preferences are scoped to the signed-in user and use the existing authenticated owner-only RLS policy.
- Supports in-app preference, email preference, publishing category, system category, and off/daily/weekly digest preference.
- Added a private editorial inbox view using existing `podcast_creator_notifications` records and owner-only SELECT RLS.
- Only editorial/review notification types are shown; action URLs are rendered only for HTTPS destinations.
- The UI uses DOM text nodes for notification content and does not trust notification text as HTML.

## Verified backend contracts

- `cr_creator_notification_preferences`: authenticated users can SELECT/INSERT/UPDATE their own row; policy predicate binds `creator_id` to `auth.uid()`.
- `podcast_creator_notifications`: authenticated users can SELECT their own rows; the existing update policy is owner-scoped.
- `podcast_episode_editorial_reviews`: creators can submit pending requests; administrator-only policy manages review decisions.
- Existing `cr_create_creator_notification(...)` inserts into the creator notification table but is not an editorial event dispatcher and is not invoked by this UI.

## Deliberate limitations

- No notifications are created by this frontend.
- No email, digest, push, webhook, or background delivery is activated.
- Saving `email_enabled` and `digest_frequency` stores preferences only; it does not send email.
- No schema, RLS, grants, functions, triggers, Edge Functions, secrets, or production settings were changed.
- Automatic editorial notification delivery still requires a separately reviewed server-side event integration, recipient authorization, idempotency, delivery logging, and retry policy.
- Browser E2E and multi-account privacy tests remain pending.
