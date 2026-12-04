# Phase 2.26 — Team Roles & Workspace Administration

**Status:** Draft implementation committed to `podcasting-2027`; disposable PostgreSQL verification pending.
**Production:** No changes. The SQL remains under `supabase/drafts/` and is not an active migration.

## Role model

The role registry supports four workspace roles for current podcast team members:

| Role | Intended workspace scope |
| --- | --- |
| Producer | Coordinate production tasks and team workflow |
| Editor | Work on assigned editorial tasks and drafts |
| Reviewer | Participate in assigned editorial review |
| Viewer | Read workspace information |

Podcast ownership and legacy manager access remain derived from the existing `private.can_manage_podcast(uuid)` authorization model. Owner/manager identities cannot be overwritten by workspace-role assignments.

Existing current team members without a role row receive the compatibility default `editor`. This avoids silently removing access from collaborators during a future rollout.

## RPCs and private storage

- `cr_list_podcast_workspace_roles(uuid)` — lists current team member IDs, derived manager status, assigned role, and whether the role is an explicit assignment or compatibility default.
- `cr_set_podcast_workspace_role(uuid,uuid,text)` — lets an existing owner/legacy manager assign or update a non-manager team member's workspace role.

Private tables:
- `private.cr_podcast_workspace_roles`
- `private.cr_podcast_workspace_role_events`

Role changes are recorded in an append-only event history. Both tables have RLS enabled, no direct client grants, and postgres ownership. RPCs are SECURITY DEFINER, pin `search_path=pg_catalog`, and grant execution only to authenticated users. Every call validates current membership and the actor's existing manager permission server-side.

## Permission enforcement boundary

This phase establishes role administration and an auditable role registry; it does **not yet change** existing task, review, draft, publishing, or episode lifecycle authorization. Those existing RPCs continue to enforce their current owner/manager/assignee/reviewer rules. A subsequent enforcement phase must explicitly map each operation to the new role model, test compatibility, and avoid widening permissions before these roles can be treated as operational security boundaries.

## Verification plan

The draft regression covers manager assignment and update, audit history, immutable manager identity, non-manager denial, and outsider denial. A separate ACL script checks function ownership, pinned search paths, authenticated-only execution, RLS, and private-table isolation. The rollback removes only Phase 2.26 objects.

## Safety

- No production SQL was applied.
- No existing production permissions or legacy `can_manage` values were changed.
- No active migration was created.
- No paid services, external notifications, or publication controls were activated.
