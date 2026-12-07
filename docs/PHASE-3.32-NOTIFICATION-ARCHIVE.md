# Phase 3.32 — Listener Notification History & Archive

## Delivered
- Persisted detected episode-alert snapshots in account-scoped browser storage.
- Added All, Unread, and Read archive filters and individual mark-read/mark-unread controls.
- Preserved Mark all read and the first-visit baseline behavior.
- Archive is bounded to the most recent 100 detected alerts.

## Privacy and boundaries
- Local to the current browser and signed-in account; not synced across devices.
- No email, push, background delivery, notification table writes, schema changes, RLS changes, grants, migrations, secrets, or production activation.
