# Phase 3.13 — Free Disposable PostgreSQL Integration Environment

## Decision

A hosted Supabase staging branch is not required for the next layer of database validation. This phase adds an ephemeral PostgreSQL 17 service to GitHub Actions. The database exists only for the duration of the job and is discarded when the runner finishes. It is not connected to any Supabase organization, project, API URL, or credential.

This is intentionally a **PostgreSQL integration harness**, not a complete local Supabase stack. It validates migration SQL, trigger behavior, outbox RLS/role grants, and transactional event behavior. It does not emulate Supabase Auth JWT validation, PostgREST, Edge Runtime, Storage, Realtime, gateway configuration, or deployed function secrets.

## What was added

- `supabase/tests/phase-3.13-local-staging-bootstrap.sql` creates minimal disposable roles, an `auth.users` fixture table, the existing editorial/episode/notification table shapes needed by the outbox migration, and synthetic test records.
- GitHub Actions starts `postgres:17` as a service container.
- CI applies the existing editorial notification outbox migration to that disposable database.
- CI runs the existing read-only schema/privilege preflight.
- CI runs the transactional Phase 3.4 trigger integration test, which rolls its fixture mutations back.

## Why PostgreSQL 17

The current Supabase CLI v3.5.0 release removed PostgreSQL 14 support. PostgreSQL 17 avoids the retired major version and provides the database features used by this migration. This job deliberately uses a PostgreSQL service container rather than starting the entire Supabase stack, keeping the test focused and lightweight.

## How to interpret a pass

A passing integration job demonstrates that:

1. The outbox migration applies cleanly to a database with the expected prerequisite table contracts.
2. RLS is enabled and the API roles do not receive direct outbox table privileges.
3. The server role has the required outbox privileges and the trigger function is not directly executable by API roles.
4. The insert/update triggers enqueue the expected assignment, resubmission, revision, approval, and rejection events.
5. The integration test rolls back its changes.

It does **not** certify the live production schema or replace full Supabase staging tests. The bootstrap uses minimal fixture definitions, so any drift in production base-table structure still needs a separate comparison.

## Safety boundaries

- No hosted Supabase project is linked or contacted.
- No production or preview branch is modified.
- No hosted migration is applied.
- No Edge Function is deployed and no secrets are configured.
- No notification worker is invoked and no user notifications are delivered.
- The PostgreSQL service is disposable and isolated to the CI job.

## Remaining full-staging work

A healthy isolated Supabase project is still needed for Auth/RLS behavior with real Supabase JWTs, deployed Edge Function authorization, CORS, gateway rate limits, worker concurrency against Supabase Postgres, and notification delivery end-to-end. The previously failed preview branch remains unsuitable; no paid branch has been created.
