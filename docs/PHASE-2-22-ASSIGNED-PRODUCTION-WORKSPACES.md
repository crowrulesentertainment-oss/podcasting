# Phase 2.22 — Assigned Production Workspaces & Revision Coordination

**Status:** Implemented on the development branch; disposable PostgreSQL and browser CI verification pending.
**Production:** No changes. SQL remains in the inactive draft file under `supabase/drafts/`.

## Creator Studio workflow

The Creator Studio now has a personal production assignment inbox and an episode-level team workspace.

Podcast owners/managers can:
- Assign a task to another current member of the podcast team
- Set a task type, priority, instructions, and optional due date
- Link an assignment to a specific open editorial review and its draft version
- Reassign open tasks to another current team member
- Review the task's activity history

Assigned team members can:
- View their own production assignments across shows
- Move an assigned task between open, in-progress, blocked, and completed
- Review task instructions and the linked editorial draft version

Managers can also cancel open tasks. Closed tasks cannot be reopened or reassigned by this workflow.

## Task model and concurrency

Tasks are scoped to an episode and a podcast team. Each task has an optimistic version number. Status updates and reassignment require the exact expected version; stale actions fail with SQLSTATE `40001` instead of overwriting a newer change.

The task activity log records creation, status changes, reassignment, and supported metadata changes. Events are immutable from the client perspective. The episode workspace returns up to 100 tasks and the personal inbox returns up to 50 assignments. Each task displays up to 20 recent activity events.

An episode is limited to 100 open tasks. Task titles are limited to 120 characters and descriptions to 3,000 characters.

## Revision coordination boundary

An assignment may link to an open review request. The linked review ID and draft version are retained as context, so the assignee knows which editorial revision the work concerns. The existing review system still governs comments, approval, and supersession.

**This phase does not introduce simultaneous multi-user editing of the same draft.** Draft payloads remain private to their respective owners, and existing version-conflict protections remain in force. The workspace coordinates assignments and review-linked work without silently merging or overwriting private draft content.

## Private database objects

Added:
- `private.cr_episode_production_tasks`
- `private.cr_episode_production_task_events`

Added authenticated RPCs:
- `cr_list_episode_production_tasks(uuid)`
- `cr_list_my_episode_production_tasks()`
- `cr_create_episode_production_task(uuid,uuid,text,text,text,text,timestamptz,uuid)`
- `cr_update_episode_production_task_status(uuid,bigint,text)`
- `cr_reassign_episode_production_task(uuid,bigint,uuid)`

Both tables have RLS enabled, no client policies, and no direct client grants. The SECURITY DEFINER RPCs are owned by postgres, pin `search_path` to `pg_catalog`, validate the signed-in user and current team membership, and are executable only by authenticated users. The private event trigger function is similarly pinned and owned.

## Verification

The disposable PostgreSQL suite covers:
- Manager-only task creation and current-team assignee validation
- Review-linked task version capture
- Assigned editor task inbox access and status update
- Optimistic stale-version rejection
- Outsider denial for listing, creation, and updates
- Manager reassignment
- RLS, function ownership, RPC grants, and rollback

Playwright covers task creation from an episode workspace and assigned task updates from the personal inbox.

## Safety

- No production Supabase migration was applied.
- No active migration file was added.
- No publication, scheduling, media, monetization, or episode lifecycle fields are modified.
- Remote drafts, reviews, and task tools remain behind the existing disabled feature flag.
