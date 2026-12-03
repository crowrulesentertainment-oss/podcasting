# Phase 2.23 — Production Calendar & Deadline Management

## Delivered

- Added a production calendar agenda to the authenticated personal assignment inbox.
- Groups assigned tasks by due date and shows the episode and current task status.
- Added in-app deadline reminders for overdue tasks and tasks due within 48 hours.
- Added per-task deadline labels and accessible reminder/calendar section labels.
- Completed and cancelled tasks are excluded from active deadline reminders.

## Data and security model

This phase reuses the Phase 2.22 private production-task RPC. It adds no tables, policies, database functions, email delivery, browser push permissions, or background schedulers. The calendar only displays tasks already returned for the signed-in assignee by the existing bounded RPC. It does not broaden team access or expose another member's tasks.

Reminder timing is calculated when Creator Studio loads or refreshes. These are in-app reminders, not guaranteed background notifications, email alerts, or push notifications. A task's due date is informational; it does not publish, schedule, or otherwise change an episode.

## Verification

- Added Playwright coverage for overdue and near-term reminders and the deadline agenda.
- Existing PostgreSQL integration remains the authority for task access controls and version checks; this phase does not alter its SQL contract.
- Production Supabase remains unchanged. No migration was applied and no deployment or paid service was activated.
