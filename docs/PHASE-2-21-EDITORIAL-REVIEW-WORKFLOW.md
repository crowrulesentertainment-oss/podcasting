# Phase 2.21 — Shared Editorial Reviews & Approval Workflow

**Status:** Implemented on the development branch; disposable PostgreSQL and browser CI verification pending.
**Production:** No changes. SQL remains in the inactive draft migration file under `supabase/drafts/`.

## Workflow

A podcast owner or manager can request a review of their current saved episode draft from another member of the same podcast team. Review requests are bound to a specific draft version and include a private snapshot of the exact content sent for review.

Assigned team members can:
- Open their assigned reviews in the Creator Studio inbox
- Read the requested editorial snapshot
- Add private comments
- Approve the reviewed version
- Request changes with an optional decision note

Draft owners can review feedback and comments, add replies, and cancel open review requests.

## Version safety

- Review approval applies only to the exact saved version requested.
- Saving, rebasing, or restoring a newer draft version automatically marks older open reviews as `superseded`.
- A reviewer cannot approve a superseded or episode-stale version.
- Approved reviews are editorial decisions only. They do not publish, schedule, modify, or change access to an episode.
- Review requests retain their own content snapshot, so feedback remains understandable even if the ordinary draft-history retention window later prunes that version.

## Private data and authorization

Added private tables:
- `private.cr_episode_draft_reviews`
- `private.cr_episode_draft_review_comments`

Both tables have RLS enabled, no client policies, and no direct client grants. Access is through narrowly scoped authenticated RPCs. Owners/managers can create requests for team members; only the assigned current team reviewer can decide; only the draft owner can cancel. Participants must still belong to the podcast team when accessing or acting on a review.

The review inbox exposes only reviews assigned to the signed-in user. Review comments are limited to 2,000 characters and 100 comments per review. The Creator Studio inbox returns the latest 50 assigned reviews, and the draft owner view returns the latest 100 requests. Review snapshots are limited by the existing draft payload contract.

## RPCs

- `cr_list_episode_draft_reviewers(uuid)`
- `cr_request_episode_draft_review(uuid,uuid,bigint)`
- `cr_list_episode_draft_reviews(uuid)`
- `cr_list_my_episode_draft_reviews()`
- `cr_add_episode_draft_review_comment(uuid,text)`
- `cr_decide_episode_draft_review(uuid,text,text)`
- `cr_cancel_episode_draft_review(uuid)`

The public RPCs are SECURITY DEFINER, owned by postgres, pinned to `pg_catalog`, and executable only by authenticated users. Private authorization and trigger helpers are also pinned and owned by postgres.

## Verification plan

Disposable PostgreSQL tests cover team reviewer eligibility, review request snapshots, reviewer-only inbox access, non-manager editor comments and approval, automatic supersession after a new draft version, outsider denial, and table/RPC ACL hardening. Playwright tests cover requesting a review from Creator Studio and completing an assigned review from the inbox.

## Safety boundaries

- No production Supabase migration was applied.
- No active migration file was added.
- Remote drafts and review tools remain behind the existing disabled feature flag.
- Review approval is separate from publishing approval and has no publication side effects.
