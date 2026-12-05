# Phase 2.46 — Guest Lounge Owner Authorization Hardening

## Scope

Candidate-only security work for the existing Guest Lounge tables. No production database, Edge Function, Auth, Storage, or RLS changes were made.

## Live read-only findings

The connected production project reports RLS enabled on all six Guest Lounge tables. Existing policies scope reads and inserts, but three owner-update paths require stricter field-level invariants:

- A guest profile owner update policy permits the owner to update the row while retaining `status` as either pending or approved. The browser UI does not expose approval fields, but direct Data API requests could attempt to change `is_published` or other platform-managed columns.
- The guest invitation response policy limits the resulting status to accepted/declined and preserves the guest owner, but does not by itself prevent changing other writable columns in the same update.
- The recording-room participant update policy allows either participant to update the row. The guest UI intends only to set `guest_ready = true`, but RLS row ownership alone does not restrict which columns the guest can modify.

The public guest-profile SELECT policy was also found to check approval without requiring `is_published = true`. The candidate changes public discovery to require both.

## Candidate remediation

`supabase/drafts/phase-2-46-guest-lounge-owner-authorization.sql` adds an invoker-context trigger contract:

- Guest profile owners may edit profile content, but cannot change identity, approval, publication, or creation metadata.
- A guest may only transition their own outstanding invitation from invited to accepted or declined; invitation metadata and participant identity are immutable to that guest.
- A guest may only change their own recording-room readiness from false to true; room metadata, creator readiness, recording state, and participant identity remain immutable to that guest.
- Existing creator/admin operations are not rewritten by this guest-specific check.
- Public profile discovery requires both approved status and explicit publication.

The trigger function is not SECURITY DEFINER and uses a fixed search path. It does not grant new privileges or change existing role grants.

## Verification

`tests/unit/guest-lounge-owner-authorization.test.js` checks the candidate SQL contract and the alignment of the browser actions. This is a source-contract test, not proof of PostgreSQL runtime behavior.

Before any production deployment, run this draft in the disposable PostgreSQL schema fixture. The integration regression now applies the draft, exercises role-switched behavior, and runs `supabase/drafts/phase-2-46-guest-lounge-owner-authorization.rollback.sql` to restore the original policy and remove the candidate triggers. The regression proves:
1. A guest cannot self-publish or approve their profile.
2. A guest cannot alter invitation metadata, participant IDs, or podcast association.
3. A guest can accept/decline only an outstanding invitation.
4. A guest cannot alter room outline, questions, creator readiness, recording status, or participant IDs.
5. A guest can mark readiness once.
6. Creators and authorized platform admins retain their intended workflows.
7. Anonymous profile discovery cannot see approved-but-unpublished profiles.

## Rollback

The paired rollback restores the original approval-only public profile policy and removes the three candidate triggers and their shared trigger function. It does not alter grants, existing RLS ownership policies, Auth, Storage, or existing data. The disposable integration verifies that the original policy is restored and no Phase 2.46 triggers remain.

## Release status

**Not production-ready.** The candidate SQL has not been applied to production. It must first pass disposable database tests, policy/trigger compatibility review, and rollback rehearsal. The wider platform still has separate catalog, private-audio Storage, RSS/playback, OAuth provider configuration, and production backup/restore gates documented in earlier phases.
