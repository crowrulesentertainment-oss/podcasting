# Phase 3.30 — Listener Notification Preferences

## Delivered
- Added independent toggles for New Episode Alerts and Following Activity.
- Both features are enabled by default.
- Changes immediately hide or show the corresponding section and are persisted in local storage scoped to the authenticated user.

## Privacy and boundaries
- Preferences are browser-local and do not sync across devices.
- Disabling a feed does not delete the underlying alert read-state or change followed shows.
- These are display preferences only; no email, push, background delivery, notification-table writes, or server-side notification configuration is enabled.
- No database schema, RLS, grants, migrations, secrets, or deployment changes.
