# Phase 3.86 — Security contract CI execution gate

## Why this phase exists

The Phase 3.85 Deno contract was added to the editorial contract workflow, but inspection of GitHub Actions showed that the workflow was triggered only by pull requests. The Phase 3.85 changes were committed directly to `main`, so the workflow did not execute for that commit. The successful Pages deployment was a separate workflow and is not evidence that the security contract ran.

## Change

The editorial contract workflow now supports:
- `push` events limited to the workflow file and the Phase 3.85 reconciliation document/test;
- `workflow_dispatch` for an operator-requested validation;
- the existing pull-request path-filtered execution.

This keeps routine pushes scoped to the security-reconciliation changes while allowing the new test to run without creating a no-op pull request.

## Acceptance criteria

- [ ] A push to the Phase 3.85 files or workflow file creates an Editorial notification contract tests run.
- [ ] The `notification-contract-tests` job executes the Phase 3.85 Deno contract test.
- [ ] The test result is successful.
- [ ] The separate disposable PostgreSQL integration job is evaluated independently.
- [ ] Pages build/deployment checks are not counted as security-contract validation.

## Current verification boundary

This phase changes GitHub Actions trigger configuration only. It does not execute the Phase 3.84 SQL inventory against Supabase, prove hosted RLS/grants, provision staging, change database schema, or activate production features. Live authorization remains NOT VERIFIED until a dedicated staging project is approved and tested.

## Stop conditions

If the workflow does not trigger, the contract test is skipped, or any job fails, record the exact run/job and fix the cause before calling Phase 3.85 CI-validated. Do not substitute a Pages build or a synthetic PostgreSQL test for a hosted staging authorization test.


## Observed result (2026-12-07)

- The Pages build/deployment workflow for the prior Phase 3.85 commit completed successfully; it was not the editorial contract workflow.
- After adding the scoped push trigger and manual-dispatch declaration, GitHub Actions history still showed no run for **Editorial notification contract tests** on the latest direct-to-main commits.
- Therefore the workflow configuration is committed, but the push-trigger execution and Phase 3.85/3.86 Deno test results are **NOT VERIFIED**. The acceptance checkboxes above remain open.
- No no-op pull request was created solely to force a check. A future validation should use an actual operator-dispatched workflow run or a substantive pull request.
