# Phase 2.31 — Isolated Candidate Deployment Simulation & Complete Team Workflow Testing

**Status:** Test plan and acceptance gates in progress. Execution against a disposable candidate environment is pending.
**Branch:** `podcasting-2027`
**Production activation:** NOT APPROVED. This phase does not authorize production deployment.
**Production impact:** None intended. Candidate tests must use disposable infrastructure and synthetic identities only.

## Objective

Validate the complete team system as one end-to-end operational workflow, not merely as isolated SQL functions. Reuse the existing Phase 2.25–2.30 PostgreSQL integration harness and Creator Studio Playwright suite. Add candidate-deployment orchestration only where it improves isolation, repeatability, evidence capture, and cleanup.

## Existing verified-in-repository foundation

The branch currently contains:
- `tests/postgres/run-integration.sh`, which bootstraps a disposable PostgreSQL fixture, applies the episode-draft and Phase 2.25–2.29 draft SQL, runs preflight/ACL/regression checks, exercises a two-session stale-writer conflict, and rolls back draft layers in reverse order.
- `tests/postgres/bootstrap.sql`, which creates synthetic auth/member/creator/podcast identities and a production-shaped authorization relationship.
- Phase 2.30 static activation preflight and read-only SQL candidate preflight.
- Playwright browser configuration with desktop Chromium and mobile Chromium projects.
- Team invitation acceptance, manager role controls, production tasks, editorial reviews, notifications, access review, and audit timeline foundations.

These are repository capabilities, not evidence that the complete suite has already passed. The latest candidate run and its logs must be captured before declaring acceptance.

## Candidate isolation contract

The candidate must be disposable and independently provisioned:
- Use a fresh PostgreSQL database/container or isolated CI service for every run.
- Use only synthetic `example.test` accounts and fixture records.
- Never point the test runner at the production Supabase URL or production database.
- Never use production Auth users, real invitation recipients, production Storage buckets, or production email delivery.
- Do not copy production member data into the candidate.
- Do not use a Supabase service-role key in browser tests.
- Keep remote draft and team activation feature flags disabled in production configuration.
- Fail closed if the target database is not explicitly identified as disposable.
- Ensure cleanup is limited to the disposable candidate database/container created by the test job.

A candidate environment may be deployed as a preview only after its secrets and database target are independently verified. This phase does not create paid infrastructure or activate external email delivery.

## End-to-end scenario matrix

### A. Invitation and identity lifecycle
1. Manager creates an invitation for a synthetic recipient and permitted role.
2. Confirm invitation is pending, expires as designed, and is visible to managers only.
3. Wrong-email account cannot accept it.
4. Correct signed-in account with a CrowRules member record accepts it.
5. Duplicate, expired, cancelled, and already-used invitations are rejected.
6. Confirm acceptance creates membership and role assignment atomically.
7. Confirm audit event records the invitation and acceptance without exposing the bearer token.

### B. Role assignment and authorization
Exercise owner, legacy manager, producer, editor, reviewer, viewer, and outsider identities where the current role contract supports them. Verify every role against each protected operation; do not infer permission from hidden UI controls.
- Allowed operations succeed.
- Disallowed operations fail at the database/RPC boundary.
- Direct private-table access remains denied.
- Anonymous and PUBLIC execute privileges remain revoked.
- A member cannot promote themselves or alter manager/owner assignments.
- Cross-podcast access is denied.

### C. Collaborative production
1. Manager creates an episode production task and assigns it to a team member.
2. Assigned member lists and updates their task within their permission boundary.
3. A second member adds a comment and a mention where supported.
4. Activity timeline and notification preferences behave consistently.
5. Reassignment is recorded and the former assignee loses task-specific access where applicable.
6. Simultaneous or stale updates fail safely without overwriting newer work.

### D. Editorial review
1. Authorized producer requests review of a saved episode draft.
2. Assigned reviewer can inspect the review projection and add comments.
3. Unauthorized viewer/outsider cannot inspect private draft/review content.
4. Reviewer submits an allowed decision with required validation.
5. Producer sees the updated state and audit/activity trail.
6. Stale draft version, cancelled review, superseded review, and invalid decision paths fail safely.
7. Approval does not publish or expose an episode unless a separately authorized publishing workflow explicitly does so.

### E. Revocation and continuity
1. Manager reassigns or completes open production tasks and resolves pending reviews.
2. Manager revokes a non-manager member.
3. Membership and explicit role removal occur atomically.
4. Revoked identity loses access on the next server-side authorization check, including attempts through an existing browser session.
5. Revoked member cannot reuse an invitation token or old workspace URL to regain access.
6. Historical discussion and audit records remain available to authorized managers.
7. Owner/legacy-manager protections and self-revocation restrictions remain enforced.

### F. Audit and access review
- Verify invite, accept, cancel, role change, and revoke events.
- Verify audit filters, deterministic pagination, and paired cursor validation.
- Verify invitation email projection is bounded and no token or private episode body is returned.
- Verify manager-only access review counts for members, invitations, tasks, and reviews.
- Verify non-managers cannot call manager-only audit/access-review RPCs.

## Rollback and cleanup

The database integration runner must:
1. Start from a fresh disposable database.
2. Apply the exact draft dependency order documented in Phase 2.30.
3. Run regression, ACL, and workflow tests.
4. Roll back Phase 2.29, 2.28, 2.27, 2.26, 2.25, and episode-draft layers in reverse dependency order.
5. Assert all draft tables, helper functions, and RPCs are absent.
6. Re-run static production-safety checks.
7. Destroy only the disposable database/container created for that run.

A failed test must still execute cleanup. Preserve logs and failure artifacts before destroying the candidate. Never run the rollback sequence against production.

## Browser workflow coverage

Use the existing Playwright server and mocked Supabase browser SDK for deterministic UI tests. Cover:
- Invitation link sign-in return path and acceptance states.
- Manager-only team controls and role updates.
- Assigned task visibility, status changes, comments, and notifications.
- Editorial review request, comments, decisions, and stale-state messaging.
- Revocation UI and subsequent denied requests.
- Audit filtering and access-review refresh.
- Desktop and mobile layouts, keyboard navigation, and accessible status announcements.

Browser mocks validate UI contracts only; they do not replace PostgreSQL authorization tests.

## CI candidate run and evidence

The candidate acceptance run must record:
- Branch name and exact commit SHA.
- PostgreSQL version and disposable database identity (non-secret).
- Each migration/draft applied and each rollback completed.
- SQL regression and ACL results.
- Playwright desktop and mobile results.
- Static production-safety preflight results.
- Cleanup assertion result.
- Any skipped tests, known limitations, and failure logs.

No pass may be inferred from a workflow file existing. A passing status must come from an actual completed run on the exact candidate commit.

## Go / no-go acceptance criteria

**GO for candidate acceptance only when all are true:**
- Full PostgreSQL integration suite passes from a fresh disposable database.
- Invitation, role, collaboration, editorial, revocation, audit, and rollback scenarios pass.
- Playwright desktop and mobile workflows pass.
- ACL/RLS and direct-table isolation checks pass.
- Cleanup confirms no candidate draft objects remain.
- Production-safety checks pass before and after the run.
- Evidence identifies the exact tested commit.

**NO-GO** for any security failure, cross-podcast data exposure, wrong-email acceptance, stale authorization after revocation, incomplete rollback, production-target ambiguity, failed cleanup, or missing evidence.

## Production approval boundary

Phase 2.31 does not apply SQL to production, alter production RLS/ACLs, change production feature flags, send invitations, send email, publish episodes, or deploy the candidate to the production service. Candidate acceptance is not production approval. Any later production rollout requires a separate review of production schema/migration history, backup/restore readiness, rollout plan, and explicit owner authorization.

## Phase 2.31.1 — Candidate CI foundation committed

The branch now includes `.github/workflows/podcasting-candidate-validation.yml`:
- Push and pull-request validation on `podcasting-2027`, plus manual workflow dispatch.
- An ephemeral PostgreSQL 16 service for the database integration/ACL/regression/rollback runner.
- A separate Playwright job that runs the configured desktop Chromium and mobile Chromium projects and uploads test evidence.
- Read-only repository permissions and bounded artifact retention.

The PostgreSQL runner now requires `CROWRULES_DISPOSABLE_DB=1` and rejects Supabase-hosted database URLs before invoking `psql`. The workflow additionally asserts the candidate database name and database user before applying any SQL.

**Verification limitation:** The workflow and guard files are committed and were re-fetched from the target branch. A completed GitHub Actions run has not yet been observed for the latest commit, so no automated pass is claimed. The CI foundation is not by itself proof that every scenario in the matrix above has a dedicated passing test.

## Phase 2.31.2 — Negative-path regression coverage committed

Additional tests now cover failure paths that are security-critical:
- PostgreSQL invitation regression explicitly expires a pending invitation, verifies manager listing labels it `expired`, and verifies the intended email account still cannot accept it.
- Playwright invitation tests verify wrong-email acceptance is denied by the server RPC, the user remains on the invitation page and may retry, expired/cancelled-style RPC denial does not produce a Creator Studio link, and malformed tokens are rejected before an acceptance RPC is attempted.
- Existing PostgreSQL regression scripts continue to exercise role assignment boundaries, editor/producer/reviewer capabilities, invitation acceptance and cancellation, task-blocked revocation, successful revocation, membership removal, audit retention, and rollback.
- Existing Playwright coverage includes manager role controls, producer/editor/viewer UI boundaries, invite creation/cancellation, member revocation, review workflows, task assignment, collaboration comments/mentions, and audit/access-review UI.

The CI workflow runs the PostgreSQL runner (including the Phase 2.26–2.29 regression scripts and reverse-order rollback) and the desktop/mobile Playwright projects. These tests have been committed, but a completed Actions run is still required before reporting runtime success.

### Phase 2.31.3 — Invitation browser coverage hardening

- The malformed-token browser case now stubs the Supabase module as well as public config, so the negative validation path cannot depend on a live external module download or call an RPC.
- Added a successful invitation-acceptance browser scenario that verifies the assigned Editor role message, Creator Studio link, and exact acceptance RPC/token arguments.
- Wrong-email and expired/cancelled-style denial scenarios continue to assert that access is not granted and that the invitation action remains retryable.
- These are committed test changes only. No local or GitHub Actions execution result has been observed; runtime status remains pending.

### Phase 2.31.4 — First observed candidate CI evidence

**Candidate commit tested:** `f6441d5d236ae7d270d5bb87088eac36e06cf8c9`  
**Canonical workflow run:** [Podcasting Candidate Validation #10](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47246266676)  
**Run result:** FAILED overall; PostgreSQL job passed, browser job failed.

Observed evidence from the canonical candidate workflow:
- PostgreSQL 16 disposable-candidate job: **PASS**. Static production-safety preflight passed before and after the test; Phase 2.30 workspace/role/invitation/audit/RLS/RPC preflight passed; inactive-creator denial passed; Phase 2.26–2.29 ACL/ownership/private-table checks passed; reverse-order rollback confirmed isolated draft objects absent.
- Playwright desktop + mobile job: **60 passed, 2 failed**. Both failures were the same strict-mode locator ambiguity in the access-review dashboard test: `getByText("Team members")` matched three elements. The invitation success, wrong-email denial, expired/cancelled denial, and malformed-token cases passed in both projects.
- The locator assertions were corrected in the subsequent commit to use exact text matching. That correction still requires a new completed CI run before it can be counted as passing evidence.

**Disposition:** NO-GO pending rerun. The disposable PostgreSQL suite has demonstrated a passing run on the tested commit; the complete candidate is not accepted until desktop and mobile browser jobs pass on the same later commit. The older standalone workflow runs also reported failures and are not substituted for the canonical candidate workflow result. No production resources or feature flags were changed.

### Phase 2.31.5 — Candidate validation completed

**Validated commit:** `3313c88b802cd2c7ed6ffdba47ab430feba8ba9b`  
**Canonical run:** [Podcasting Candidate Validation #12](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47248351016)  
**Overall result:** **SUCCESS**

Evidence:
- Disposable PostgreSQL integration and rollback job: **SUCCESS**.
- Creator Studio desktop and mobile browser job: **SUCCESS**.
- Playwright report: **62 passed, 0 failed** across Chromium desktop and mobile Chromium.
- Invitation scenarios passed on both projects: successful acceptance, wrong-email denial, expired/cancelled denial, and malformed-token rejection.
- Candidate database guard and static production-safety safeguards were retained; candidate database work remained isolated and rolled back.

**Candidate test disposition:** **GO for the isolated candidate test scope on this commit.** This is not approval to activate the team system in production. Production migrations, production RLS/ACL changes, production feature flags, invitations to real members, email delivery, paid infrastructure, and any live publishing remain outside this authorization and require separate approval and their own preflight/review.
