# Phase 1.5 — Community and Network

## Delivered frontend
- `community.html` and `assets/js/community.js` provide a searchable directory of listener profiles where `is_public` is true and member follow/unfollow actions.
- `listener-profile.html` and `assets/js/listener-profile.js` provide handle-based public member pages, member-to-member follow state, visible connection counts for signed-in viewers, and earned achievement badges.
- `notifications.html` and `assets/js/notifications.js` provide a private inbox for the signed-in user and per-notification mark-as-read actions.
- `assets/css/community.css` provides responsive styling for directory cards, public profiles, achievements, and notification items.
- `assets/js/app-shell.js` now links Community, Member Directory, and Notifications through the shared navigation and signed-in account actions.
- Listener Studio now offers a View Public Profile link only when the listener has set their profile to public and has a handle.

## Existing Supabase contracts reused
- `cr_podcast_profiles_v5`: public SELECT is limited by the existing `is_public IS TRUE` policy; authenticated profile writes remain owner-scoped. The UI lets listeners explicitly switch visibility off; existing database defaults are not changed.
- `cr_podcast_user_follows_v5`: authenticated members can manage their own outgoing follows. Cross-member follow reads are constrained by the existing public-profile rules.
- `cr_podcast_achievements_v5` and `cr_podcast_user_achievements_v5`: active achievement definitions and earned achievements are read under their existing policies. The browser never awards achievements or edits points.
- `cr_podcast_social_notifications_v5`: a member can read and mark their own notifications as read. No insert policy exists for the browser role, so this UI does not fabricate notifications or write notification events. Notification creation remains with the existing backend workflows.
- Profile avatars are rendered only from HTTPS URLs. User-generated profile and notification text is rendered with text nodes, not HTML injection.

## Security and scope
- Verified the relevant table columns, constraints, grants, and RLS policies using read-only Supabase inspection.
- No schema, row, grant, policy, Storage, Edge Function, or production settings were changed.
- No cross-app Tacoma Nights or CrowSpace tables were repurposed for podcasting.
- Private profiles remain absent from the public directory and inaccessible by the public profile route.
- Signed-out visitors can browse public member profiles and achievement displays; private notification inboxes and follow actions require sign-in.
- No new notification generation, public messaging, group creation, or achievement-awarding workflow is enabled in this phase.
- Browser E2E and signed-in multi-account testing remain pending. Production activation remains separate and requires explicit approval.
