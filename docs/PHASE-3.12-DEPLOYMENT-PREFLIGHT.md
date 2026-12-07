# Phase 3.12 — Notification Deployment Preflight & Final Readiness

## Completed source checks

The new offline Deno preflight suite verifies:

- Operations CORS is driven by `PODCAST_OPERATIONS_ALLOWED_ORIGINS`, matches exact origins, rejects malformed/path-bearing and credential-bearing origins, and fails closed when missing.
- The worker is POST-only, uses its server-side secret header, enforces a minimum 32-character configured secret, and keeps batch/retry bounds.
- Browser notification dashboard assets contain no service-role key, worker secret, or operations allowlist configuration.
- The outbox migration retains RLS and denies direct `anon` / `authenticated` access while granting the worker's `service_role` access.
- GitHub Actions runs both function type-checks and the notification source, readiness, simulation, and deployment-preflight suites.
- Deployment documentation preserves environment separation and explicit approval gates.

The operations endpoint's numeric content-length and Bearer-token regex patterns were also corrected during this preflight. The existing regression test for wildcard CORS was corrected to check the actual forbidden pattern.

## CI command

```sh
deno test --allow-read supabase/tests/phase-3.12-deployment-preflight.test.ts
```

The GitHub Actions workflow runs this alongside the existing type-checks and test suites.

## What this preflight does not prove

These are repository/source-contract checks. They do not inspect actual Supabase secret values, prove staging/production project separation, test deployed gateway rate limits, perform live CORS preflight requests, or exercise the worker against PostgreSQL. No secret values are requested, printed, or stored by this test suite.

## Deployment readiness status

- [x] Source requires an exact-origin CORS allowlist and fails closed without it.
- [x] Worker invocation requires a dedicated server-side secret and POST.
- [x] Browser assets contain no privileged notification secrets.
- [x] Outbox migration source retains server-only role grants.
- [x] CI covers source/type/simulation/preflight tests.
- [ ] Confirm actual approved production UI origin(s).
- [ ] Provision a healthy isolated staging project (no paid branch created).
- [ ] Configure unique staging secrets in the staging Edge Function environment.
- [ ] Verify production and staging project refs and credential separation.
- [ ] Apply migration and deploy functions only in isolated staging after explicit authorization.
- [ ] Test live CORS, admin authorization, rate limiting, worker failure recovery, and notification RLS in staging.
- [ ] Obtain separate explicit approval before production migration, function deployment, or delivery activation.

## Safety status

No Supabase project was accessed or modified in this phase. No secrets were set, no migrations applied, no Edge Functions deployed, no schedule created, and no notifications sent. The previously inspected preview branch remains unsuitable because its migrations failed; no replacement branch or paid resource was provisioned.
