# Phase 2.7 — Reviewer Workload & Editorial Notification Visibility

## Implemented
- Added a reviewer workload panel to the administrator editorial workbench.
- Workload counts are derived from the latest 100 existing editorial review rows and grouped by assigned reviewer UUID.
- Shows assigned reviewer count, active unassigned requests, and open requests older than seven days.
- Displays total assignments and pending, in-review, and revision-request counts for each assigned reviewer.
- Looks up reviewer names only from `cr_podcast_profiles_v5` rows with `is_public = true`. Private or unavailable profiles are not exposed; the UI uses a generic label.
- Creator Studio now reads the signed-in creator's own `podcast_creator_notifications` rows under the existing own-row SELECT policy and surfaces notifications whose type contains “editorial” or “review” on the corresponding episode card.

## Authorization and existing contracts
- Admin access still requires the signed-in user's active `cr_admins` row.
- Reviewer workload is computed from the administrator-readable editorial review queue.
- Reviewer profile labels use only the existing public profile SELECT policy.
- Creator notifications are read only for `user.id`; the existing `creator_notifications_select_own` policy remains the authorization boundary.
- No auth user directory, email addresses, private profile fields, or other users' notifications are queried.

## Notification delivery limitation discovered
- `podcast_creator_notifications` has SELECT and UPDATE-own policies, but no authenticated INSERT policy.
- The existing `cr_create_creator_notification` RPC is SECURITY INVOKER. Although EXECUTE is granted, it inserts into that table and does not bypass its row-level security. It is therefore not a safe client-side delivery mechanism for notifying another user.
- This phase does not call that RPC, insert notifications, send email, or dispatch push notifications.
- A secure notification delivery implementation requires a reviewed server-side function/Edge Function or database policy/trigger design with recipient validation, event allowlisting, preference checks, and auditability. That backend change is not made here.

## Reviewer directory limitation
- The current `cr_admins` table policy allows a user to read only their own admin row. There is no safe browser-readable directory of all eligible reviewers.
- The new panel therefore reports reviewers already assigned to requests and resolves names only when their profile is public. It does not offer an unassigned-user search or claim that every public profile is eligible to review.

## Not implemented
- No notification creation, email delivery, push delivery, assignment alerts, revision alerts, approval alerts, or read/unread controls.
- No reviewer deadlines or historical event log beyond the current review row timestamps and existing admin audit mechanism.
- No new tables, columns, grants, RLS policies, RPCs, triggers, Edge Functions, or data writes.
- Browser E2E, admin account, creator account, and mobile testing remain pending.

## Production safeguards
- No episode review statuses, assignments, feedback, publishing state, scheduled dates, or RSS feeds were changed.
- Root countdown `index.html` remains unchanged.
