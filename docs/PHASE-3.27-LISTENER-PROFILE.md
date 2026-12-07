# Phase 3.27 — Listener Profile Customization & Personal Listening Identity

## Delivered
- Added a live listener identity card preview for the existing display name, public handle, and bio fields.
- Added three profile accent options: CrowRules Crimson, Pacific Gold, and Evergreen Ice.
- Added an account-scoped local preference key for the selected accent.

## Privacy and compatibility
- Existing profile fields continue to use the established `cr_podcast_profiles_v5` upsert scoped to the authenticated user's `user_id`.
- Accent choice is local presentation only. It is not uploaded, does not affect the public profile, and does not change account permissions.
- No new database columns, migrations, RLS/grant changes, image uploads, or production deployments.

## Verification
- Regression test asserts the profile preview, available accent options, local storage scope, and accent styles.
- Existing workflow checks browser modules and the disposable PostgreSQL integration suite.
