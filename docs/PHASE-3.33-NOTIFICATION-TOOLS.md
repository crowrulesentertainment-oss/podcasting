# Phase 3.33 — Notification Center Search, Sorting & Retention

## Delivered
- Search archived alerts by episode or show title.
- Filter by All, Unread, or Read.
- Sort by newest, oldest, or episode title.
- Retain the latest 30, 60, or 100 alert records, configurable per account/browser.
- Clear read alerts without removing unread alerts.

## Privacy and limits
- Browser-local account-scoped storage; no cross-device synchronization.
- Reducing retention immediately prunes older records.
- No email, push, background delivery, database writes, schema, RLS, grants, migrations, secrets, or production activation.
