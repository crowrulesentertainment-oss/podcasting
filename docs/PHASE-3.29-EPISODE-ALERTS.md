# Phase 3.29 — Listener New Episode Alerts

## Delivered
- Added a New Episode Alerts panel to Listener Studio.
- Detects published episodes that appear in the signed-in listener's followed-show feed after its initial baseline.
- Displays unread count, episode title, show, and an episode link; supports marking all currently loaded alerts as read.
- First visit records a baseline to avoid treating the existing catalog as new.

## Privacy and boundaries
- Alert state is stored in browser local storage under a key scoped to the authenticated user ID.
- Only episodes from the listener's existing followed-show feed are considered.
- This is not push, email, or server-side notification delivery. It does not write to notification tables or change production notification settings.
- No schema, RLS, grants, migrations, secrets, or deployment changes.

## Limitations
- Browser-local state does not sync across devices and may be cleared with browser storage.
- New episodes are detected when Listener Studio is opened/refreshed, not continuously in the background.
- The current feed is limited to its most recent 40 published episodes; unread display is capped at 12.
