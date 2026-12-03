# Phase 2.24 — Team Communication Center

## Delivered

- Added private, task-scoped discussion threads for current podcast team members.
- Added a personal production notification inbox for assignment, reassignment, and task-status events.
- Added recipient-only notification read state.
- Added bounded comment and notification queries, comment length limits, and a per-task discussion cap.
- Added Creator Studio controls to read and post task comments and mark notifications as read.

## Security model

Discussion comments and notifications live in the unexposed private schema. Direct client table grants are revoked and RLS is enabled. All client access uses narrow authenticated RPCs with pinned `search_path`, explicit team-membership checks, and recipient ownership checks. Notification rows are visible only to their recipient. Task discussions are visible only to current members of the podcast team.

Notifications are in-app only. No email, push, SMS, realtime subscription, or background delivery was enabled. The notification feed is bounded to the latest 50 entries; each task discussion returns up to 50 comments and is capped at 200 comments per task.

## Verification

- Extended PostgreSQL ACL checks for all 22 authenticated-only RPCs, private table grants, owners, and RLS.
- Extended transactional SQL regression coverage for notification creation, recipient read state, authorized discussion comments, and outsider denial.
- Added Playwright coverage for notification reading and task discussion posting.
- Rollback removes the new tables, trigger, and RPCs.
- Production Supabase remains unchanged; the SQL remains under `supabase/drafts/` and is not applied.
