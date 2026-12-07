# Phase 3.31 — Listener Notification Center

## Delivered
- Consolidated New Episode Alerts, Following Activity, and independent display preferences into one Notification Center.
- Added combined unread and update counts, semantic section headings, and responsive two-column/stacked layout.
- Preserved existing account-scoped local preferences and read-state storage.

## Accessibility
- Added labelled sections for alerts and activity.
- Retained the live status region for preference save feedback and keyboard-operable native controls.

## Boundaries
- Browser-local only; no cross-device sync, email, push, background delivery, notification-table writes, database schema, RLS, grants, migrations, secrets, or production activation.
