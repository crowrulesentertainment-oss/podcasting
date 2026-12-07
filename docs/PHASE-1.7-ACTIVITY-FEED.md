# Phase 1.7 — Activity Feed and Live Network Updates

## Delivered frontend
- `activity.html` and `assets/js/activity.js` provide a signed-in listener activity feed combining:
  - Newly published episodes from shows the listener follows.
  - New discussion, question, and episode-share posts in the listener's joined circles.
  - Upcoming scheduled events in joined Podcasting circles.
  - Achievement awards earned by members the listener follows, where their profiles are public.
  - The listener's own private social notifications.
- Feed controls allow the listener to show/hide episode, circle, achievement, and notification categories. These preferences are stored locally on the current device.
- The activity page refreshes manually on request and subscribes to Supabase Realtime INSERT events for the signed-in user's notifications, circle posts, and circle events.
- `notifications.html` now supports all/unread filtering, mark-one-read, mark-all-read, and live notification inserts.
- The shared navigation, footer, and signed-in account menu link to Activity.

## Existing Supabase contracts reused
- Followed shows are read from `cr_podcast_follows_65`; new episode cards come from `podcast_public_episodes` and are restricted to `status = 'published'` with a non-null `published_at`.
- Followed member IDs are read from the signed-in user's own rows in `cr_podcast_user_follows_v5`. Achievement rows are visible only when the target profile is public (or is the current user), as enforced by existing RLS.
- Joined circles are read from the signed-in user's own rows in `podcast_community_circle_members`. Posts and scheduled events are read from those circle IDs and filtered to `branch_key = 'podcasting'`.
- Private notifications are read and updated only for `user_id = auth.uid()`. The existing notification table is already included in the `supabase_realtime` publication.
- Circle posts and circle events are already included in the `supabase_realtime` publication. Existing RLS determines which records are delivered to a subscriber.
- Supabase's current Realtime Postgres Changes contract applies RLS to records delivered to clients. The frontend uses the existing published tables and does not create custom broadcast topics or relax Realtime authorization.

## Preference and delivery boundaries
- Activity category toggles and notification inbox filters are device-local presentation preferences only. They do not unsubscribe users from server-side notifications, alter email delivery, or modify notification-generation workflows.
- New episode items are assembled when the activity feed loads or is manually refreshed. The current published episode view is not subscribed as a Realtime source.
- Notification inserts and circle posts/events update the feed live when the current session is subscribed and authorized.
- No browser-side notification inserts, synthetic episode events, achievement awards, verified listening writes, or ranking writes are performed.

## Security and release scope
- All content is read through the existing public catalog views and user/member RLS policies.
- User-generated post and notification content is rendered using text nodes.
- No database schema, rows, grants, policies, publication membership, Storage settings, Edge Functions, or production settings were changed.
- Browser E2E, Realtime reconnect, multi-account privacy, and mobile background/resume tests remain pending. Production activation remains separate and requires explicit approval.
