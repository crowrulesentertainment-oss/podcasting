# Phase 2.27 — Role-Based Permission Enforcement

**Status:** Draft committed to `podcasting-2027`; disposable PostgreSQL CI verification pending.
**Production:** Unchanged. No migration applied to the live Supabase project.

## Permission matrix

| Capability | Producer | Editor | Reviewer | Viewer |
| --- | --- | --- | --- | --- |
| Read workspace | Yes | Yes | Yes | Yes |
| Save/rebase/restore own episode draft | Yes | Yes | No | No |
| Request/cancel own editorial review | Yes | Yes | No | No |
| Create/reassign production tasks | Yes | No | No | No |
| Update own assigned task | Yes | Yes | No | No |
| Decide an assigned review | Yes | Yes* | Yes | No |
| Comment on tasks/reviews | Yes | Yes | Yes | No |

* Existing teams historically allowed an assigned current team member to review, and the Phase 2.26 compatibility default is Editor. Editor retains assigned-review compatibility; explicit Viewer is read-only.

Podcast owners and legacy `can_manage` managers retain their existing manager access. Unassigned current team members retain the Phase 2.26 compatibility default of Editor until a manager assigns a role.

## Enforcement

- Adds private `cr_podcast_workspace_has_permission(uuid,uuid,text)`, callable only from privileged database code.
- Replaces draft save/rebase/read/history/restore/delete checks with `edit_draft`.
- Replaces review request/cancel/list checks with role-aware permissions and gates decisions/comments.
- Gates task creation/reassignment to Producer/manager; assigned task status updates to Producer/Editor.
- Gates task comment creation and mention-aware comments; viewers retain read-only access.
- Authorization is checked inside the database RPCs. Client-side controls are not treated as a security boundary.

## Verification and rollback

Disposable PostgreSQL tests exercise Viewer denial, Editor draft access and task-creation denial, Producer task management, assigned task updates, Reviewer decisions, RPC ACLs, and rollback. Creator Studio browser tests cover role-gated draft editing and task assignment controls for Producer, Editor, and Viewer. The rollback restores the previous Phase 2.26-era RPC bodies and removes the helper. No Phase 2.26 role tables are dropped by this rollback.

## Safety

- SQL remains under `supabase/drafts/`.
- No production Supabase schema, Auth, RLS, Storage, or Edge Function changes.
- No paid services or external notification delivery.
