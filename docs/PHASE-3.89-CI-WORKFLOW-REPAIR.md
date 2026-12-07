# Phase 3.89 — Security Contract CI Workflow Repair

**Status: workflow structure repaired; hosted execution still requires GitHub Actions evidence.**

## Finding

The editorial security-contract workflow contained two top-level `push` keys under `on`. YAML mappings must not contain duplicate keys. Depending on parser behavior, one trigger could override the other or the workflow could be rejected, so the intended push trigger was not reliably defined.

## Repair

- Removed the short duplicate `push` mapping.
- Retained one canonical push trigger restricted to `main` and the existing explicit path allowlist.
- Kept the manual `workflow_dispatch` trigger.
- Preserved the existing pull-request path filter.
- Added Phase 3.89 documentation and contract-test paths to the canonical push allowlist.
- Added an explicit Deno step for the Phase 3.89 contract test.
- Preserved the Phase 3.85–3.88 contract test steps and the disposable PostgreSQL harnesses.

## Acceptance checks

The contract test asserts:
- Exactly one top-level `push` trigger exists.
- The push trigger is restricted to `main`.
- Manual dispatch remains available.
- Phase 3.85–3.89 contract files are included in push paths.
- The Phase 3.89 Deno test has an explicit workflow step.

## Boundaries

This is a GitHub Actions configuration repair only. It does not create or modify Supabase organizations/projects, run migrations, change credentials, query production, or begin hosted security testing. The existing production project remains untouched.

A successful GitHub Actions run must be observed before claiming the contract tests passed. If no run appears, CI remains unverified.
