# Phase 2.32 — Production Readiness Assessment & Controlled Activation Planning

**Status:** Assessment documented; **NO-GO for production activation**.
**Branch:** `podcasting-2027`
**Assessment baseline:** `d6bdfd28a17fb9b74f0d4d56e22f9c28f4f5e8bd`
**Production impact:** None. This phase is documentation and planning only. No production SQL, migrations, RLS/ACL changes, Storage policy changes, feature flags, invitations, email delivery, publishing, or infrastructure were changed.

## Executive decision

The candidate workflow is useful evidence, but it is not sufficient to authorize activation. The repository's prior read-only production audits identify unresolved catalog-column exposure, a public episode policy that does not distinguish free from premium episodes, and a broad anonymous read policy on the private `podcast-audio` bucket. These are material blockers for public catalog and media delivery.

The Phase 2.31 canonical Candidate Validation run #13 subsequently completed successfully on assessment baseline `d6bdfd28a17fb9b74f0d4d56e22f9c28f4f5e8bd`: disposable PostgreSQL integration/rollback passed, and desktop/mobile Playwright completed with **62 passed**. Evidence: [Candidate Validation #13](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47248626258). This supports candidate acceptance for that exact commit only. A separate newer validation run was queued after the Phase 2.32 documentation commits; its result must be checked before treating the documentation-head commit as CI-verified.

## Phase 2.31 candidate evidence reconciled\n\n- Canonical run: [Candidate Validation #13](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47248626258).\n- Tested commit: `d6bdfd28a17fb9b74f0d4d56e22f9c28f4f5e8bd`.\n- Disposable PostgreSQL integration and rollback job: success.\n- Creator Studio desktop/mobile browser job: success; log reports **62 passed**.\n- The Playwright report artifact was uploaded by the run.\n- The latest Phase 2.32 documentation commit has a separate validation run queued; do not transfer the previous run's result to a different SHA.\n\nThis closes the Phase 2.31 candidate test evidence gap for the tested commit, not the production activation gates below.\n\n## Evidence reviewed

- Phase 1 security contract and Phase 1.6 security gate: prior read-only production catalog, grant, RLS, Storage-policy, and advisor observations.
- Phase 2.30 activation-readiness package: candidate preflight, static guard, migration order, rollback order, and explicit owner approval checklist.
- Phase 2.31 isolated candidate workflow plan and current branch CI configuration.
- Phase 2.28 invitation regression script: synthetic identities, wrong-email rejection, expiry/cancellation, membership, role and revocation checks, wrapped in rollback.

These documents describe earlier observations and repository test intent. They do not prove that production conditions remain unchanged or that a production backup/restore has been tested.

## Readiness findings

### 1. Production data and migration inventory — OPEN

Before proposing any production change:
- Capture a fresh read-only inventory of schemas, tables, columns, constraints, indexes, functions, triggers, views, grants, RLS policies, Storage buckets/policies, Auth dependencies, and migration history.
- Map each proposed object to existing production objects and dependent applications/workers.
- Identify migration-history drift and confirm no historical migration will be replayed blindly.
- Preserve the existing Auth users, member identities, creator relationships, podcast records, episodes, Storage objects, and Edge Functions.

**Gate:** reviewed inventory and dependency map attached to a future change plan.

### 2. Public catalog exposure — BLOCKER

The Phase 1.6 audit found anonymous SELECT access to sensitive columns including podcast author email/social links and episode audio URL/processing/production fields. Table grants are not column-safe merely because the UI selects a narrow projection.

**Gate:** design and verify a minimal public projection (or equivalent narrow access contract), with explicit anonymous and authenticated column-level tests and compatibility checks for existing clients. No blanket revoke without dependency analysis.

### 3. Episode publication and entitlement boundary — BLOCKER

The audited public episode policy checked published episode and parent podcast status but did not constrain `access_level` to free content.

**Gate:** prove anonymous access returns only published free episodes; prove premium metadata and playback require the intended authenticated entitlement path; retain owner/collaborator/admin management access.

### 4. Audio Storage authorization — BLOCKER

The prior audit found `podcast-audio` configured private while `podcast_audio_public_read` allowed anon/authenticated SELECT for every object in that bucket, without checking publication or entitlement.

**Gate:** verify object-key conventions and all dependent upload/playback clients, then design a published-free-only authorization path or trusted resolver. Test anonymous, owner, collaborator, premium subscriber, and admin access. Do not store drafts or premium audio in this bucket while the mismatch is unresolved.

### 5. Other private Storage paths — OPEN

Re-inspect `crowrules-podcast-studio`, `podcast-premium`, `podcast-live-recordings`, `guest-lounge-private`, `podcast-guest-recordings`, and `cr-podcast-media`. Verify path ownership, guest-room membership, entitlement checks, MIME/size constraints, signed URL lifetime, and update/upsert grants. Treat undocumented access as denied until proven.

### 6. Team workspace migration and authorization — OPEN

Use the Phase 2.30 dependency order and read-only preflight. Before activation, verify every function definition, owner, SECURITY DEFINER/INVOKER mode, fixed search path, EXECUTE ACL for PUBLIC/anon/authenticated, RLS policy, and direct-table denial. Confirm all team actions enforce authorization at the database/RPC boundary and that revocation is effective on the next server-side check.

Do not infer safety from hidden UI controls or from a passing mocked browser test.

### 7. Backup, restore, and rollback — NOT VERIFIED

No evidence in the reviewed documents establishes a recent production backup restore test.

Required before any production migration:
- Confirm backup/PITR coverage and retention for the current plan.
- Record a pre-change recovery point and responsible operator.
- Restore into an isolated environment and validate Auth/member relationships, podcast/episode records, Storage metadata/object availability, and Edge Function dependencies.
- Define forward-fix and rollback decision points; schema rollback alone must not be assumed to reverse data transformations or external side effects.
- Establish a maintenance/communications plan and stop conditions.

### 8. Feature flags and operational controls — OPEN

Keep remote draft and team workspace activation flags disabled in production. Keep invitation delivery, external email, publishing automation, and paid infrastructure inactive. Any future rollout should use a separately reviewed, reversible flag and staged cohort plan, with monitoring and a named rollback owner.

### 9. Observability and post-change verification — OPEN

Define pre/post checks for Auth errors, RPC authorization denials, Storage 401/403/404 behavior, database errors/latency, episode visibility, RSS validity, playback resolution, and team activity. Establish an observation window and rollback thresholds before any activation.

## Controlled activation sequence (planning only)

1. Complete fresh read-only production inventory and resolve migration-history drift.
2. Reconcile Phase 2.31 exact CI run evidence; require PostgreSQL and desktop/mobile browser jobs to be completed and successful on the same commit.
3. Resolve public catalog, episode entitlement, and audio Storage blockers through separately reviewed designs and isolated tests.
4. Verify remaining private Storage paths and all relevant RPC/view/function security contracts.
5. Prove backup restoration and rehearse migration/rollback in a production-shaped isolated environment.
6. Prepare a minimal, ordered migration package with verification SQL, rollback/recovery plan, monitoring, and owner/operator assignments.
7. Conduct a separate go/no-go review and obtain explicit owner approval for the exact migration set and rollout window.
8. Only after that approval, execute the approved staged rollout and verify each gate before proceeding.

## Decision matrix

| Area | Current disposition | Production gate |
|---|---|---|
| Branch isolation | Confirmed on `podcasting-2027` | Keep all work on this branch |
| Candidate CI | Exact latest run needs reconciliation | Both canonical jobs green on same SHA |
| Catalog column exposure | Blocked by prior audit | Safe public projection verified |
| Free/premium episode boundary | Blocked by prior audit | Anonymous free-only test passes |
| `podcast-audio` Storage policy | Blocked by prior audit | Object-level authorization verified |
| Other private Storage | Open | Full path/role matrix passes |
| Team workspace ACL/RLS | Open | Read-only preflight and role matrix pass |
| Backup restore | Not verified | Successful isolated restore rehearsal |
| Rollback | Design exists; production rehearsal absent | Rehearsed recovery plan |
| Feature activation | Not approved | Explicit owner authorization |

## Explicit non-actions

This phase does not:
- Connect to or query production Supabase.
- Apply, generate, or replay a production migration.
- Change RLS, grants, function ACLs, Storage policies, Auth settings, or production feature flags.
- Send invitations or emails, publish content, or activate media delivery.
- Create paid infrastructure or deploy a production service.

**Final disposition: NO-GO for production activation.** Candidate CI completion, a documented readiness package, or a successful isolated rehearsal does not replace explicit owner approval for production changes.
