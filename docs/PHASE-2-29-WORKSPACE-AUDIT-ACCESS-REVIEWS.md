# Phase 2.29 — Workspace Audit Dashboard & Access Reviews

**Status:** Draft implementation committed to `podcasting-2027`; disposable PostgreSQL and browser verification pending.
**Production:** Unchanged. No live Supabase schema or membership records have been modified.

## Manager access review

Creator Studio's workspace administration panel now includes a manager-only access review snapshot:
- Current team member and manager counts.
- Pending and expired invitation counts.
- Open production task and pending editorial review counts.
- Workspace role-change and membership-event totals.
- Per-member assigned/default role source, outstanding tasks, pending reviews, and last recorded access change.

The snapshot is generated server-side. It is not a live subscription; managers can refresh it by reopening the workspace administration panel. It does not include private episode content or member profile details beyond the existing team-role display name.

## Combined audit timeline

The timeline combines the Phase 2.26 role-change history and Phase 2.28 invitation/membership events:
- Invitation created and accepted.
- Invitation cancelled.
- Member access revoked.
- Workspace role changed.

Managers can filter by event type and page backward through the history. The RPC validates the page size, filter, and paired cursor values; results are ordered deterministically by timestamp and event key. Invitation events include the invited account email when the associated invitation record is available. Account identifiers are shown as abbreviated IDs in the interface when an email is not available.

## Authorization and data handling

- Both RPCs require a signed-in user and verify podcast owner/legacy-manager access inside PostgreSQL.
- Both functions are SECURITY DEFINER, owned by postgres, use `search_path=pg_catalog`, and are executable only by authenticated users.
- The RPCs return bounded, explicit JSON projections; no direct client table grants are added.
- The access review aggregates workload counts from the existing production task and editorial review records.
- The audit timeline is read-only. It does not edit roles, invitations, memberships, tasks, or reviews.
- Non-managers cannot use either RPC to inspect workspace access or audit history.

## Verification

Disposable PostgreSQL tests cover manager-only access, member and manager counts, pending invitation counts, role-change and invitation events, invitation email projection, event filtering, bounded page size, incomplete cursor rejection, cross-podcast denial, and RPC ACLs. Creator Studio browser tests cover the manager dashboard and event filtering.

## Safety

- SQL remains under `supabase/drafts/`; no production migration has been applied.
- Existing Auth, RLS, Storage, Edge Functions, membership data, and notification delivery remain unchanged.
- No paid services or external email delivery have been activated.
