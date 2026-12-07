# Phase 3.8 — Free Staging & Deployment Readiness

## Outcome

Added a no-cost, offline validation layer for the editorial notification system. This phase does not provision infrastructure or connect to a live database.

## Delivered

- Expanded the GitHub Actions path filters to include the notification operations Edge Function, dashboard HTML/JavaScript, and Phase 3.8 test suite.
- Kept independent Deno type-checks for the worker and admin operations endpoint.
- Added offline source-contract tests for server-side bearer-token validation, active administrator authorization, aggregate-only metrics, read-only operations, missing-migration behavior, safe DOM text rendering, server-only secrets, and outbox RLS/grants.
- Kept the staging SQL preflight and transactional trigger integration test as manual staging-only assets. They are not run against production or simulated as if a database were available.

## Run locally

Install Deno 2, then run:

```sh
deno check supabase/functions/podcast-editorial-notification-worker/index.ts
deno check supabase/functions/podcast-editorial-notification-operations/index.ts
deno test --allow-read supabase/tests/phase-3.3-notification-contract.test.ts
deno test --allow-read supabase/tests/phase-3.8-free-readiness.test.ts
```

No database URL, Supabase secret, service-role key, or worker secret is required for these checks. Deno may need network access once to resolve the pinned JSR/npm dependencies; test execution itself reads repository files only.

## Scope and limitations

- These are source-contract checks, not PostgreSQL integration tests, browser end-to-end tests, or a deployed Edge Function test.
- No fake queue metrics are generated.
- No Supabase project or branch is created.
- No migration is applied; no Edge Function or schedule is deployed.
- No secret is written to the repository.
- No notification is sent, and email/push remain disabled.
- The existing failed preview branch is not used.
- Production remains unchanged.

## Acceptance gate

Phase 3.8 source readiness is complete when the GitHub Actions workflow passes both type checks and both source-contract suites. Actual staging acceptance remains blocked until a healthy isolated environment is available and separately approved.
