# Phase 2.28 — Team Invitations & Membership Lifecycle

**Status:** Draft implementation committed to `podcasting-2027`; disposable PostgreSQL and browser verification pending.
**Production:** Unchanged. No live Supabase schema, Auth, or membership data has been modified.

## Team invitation workflow

- Podcast owners and legacy managers can create invitations for a normalized email address and choose Producer, Editor, Reviewer, or Viewer.
- Each invitation receives a cryptographically unpredictable UUID token, is valid for seven days, and is returned once to the authorized manager as a shareable link.
- Invitations are not emailed automatically. The manager copies and sends the link using their preferred communication channel; no paid email provider or external delivery service is activated.
- The invitee signs into CrowRules and accepts the invitation. The database checks that the authenticated account email exactly matches the invited email, the invitation is still pending and unexpired, and the account has a CrowRules member record.
- Acceptance creates the podcast team membership and assigns the invited workspace role in the same database transaction.
- A one-time acceptance page is available at `team-invitation.html`. Sign-in preserves the invitation token in its local return URL.

## Manager controls

Creator Studio's workspace administration panel now supports:
- Creating invitations and copying the one-time invitation URL.
- Listing invitation state and expiry.
- Cancelling pending invitations.
- Changing roles for current non-manager team members.
- Revoking a current non-manager member's podcast access.

Owners and legacy managers cannot be demoted or removed through this workflow. A manager cannot revoke their own access. Revocation removes the podcast membership and explicit workspace role in one transaction, so the existing role-aware RPC permission checks deny future workspace operations. Managers must first reassign or complete the member’s open production tasks and resolve their pending editorial reviews; this prevents orphaned work. The member’s outstanding notifications for that podcast are cleared, while the historical discussion and audit trail remain.

## Private records and authorization

- `private.cr_podcast_workspace_invitations` stores pending/accepted/cancelled invitation state and the one-time token.
- `private.cr_podcast_workspace_membership_events` records invite, accept, cancel, and revoke events.
- Both tables have RLS enabled, postgres ownership, and no direct client grants.
- Five SECURITY DEFINER RPCs use `search_path=pg_catalog`, are owned by postgres, check `auth.uid()`, revoke PUBLIC/anon execution, and grant execution only to authenticated users.
- Email matching and role/membership validation happen inside PostgreSQL; client controls are not a security boundary.
- Tokens expire after seven days and are invalidated by acceptance or cancellation.

## Important operational notes

- This phase does not send email. The generated URL is a bearer invitation; share it only with the intended recipient.
- A recipient must sign in using the exact invited email and have a CrowRules member profile. The invitation cannot be accepted by a different signed-in email.
- Revocation removes access to this podcast workspace; it does not delete the person's CrowRules account or affect their memberships in other podcasts.
- The implementation does not remove owners or legacy managers. Owner/manager transitions remain an explicit administrative process outside this workflow.

## Verification

The disposable PostgreSQL suite covers invitation creation, duplicate prevention, invitation listing, wrong-email denial, successful acceptance, role application, cancellation, access revocation, open-task revocation blocking, audit history, non-manager denial, ACLs, private-table isolation, and rollback. Creator Studio browser tests cover the acceptance experience and role controls.

## Safety

- SQL is under `supabase/drafts/`; no production migration was applied.
- Existing Supabase Auth users, confirmation settings, RLS, Storage, Edge Functions, and production records remain untouched.
- No paid infrastructure or external email service was created.
