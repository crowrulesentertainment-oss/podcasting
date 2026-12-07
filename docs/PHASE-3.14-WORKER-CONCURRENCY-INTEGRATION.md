# Phase 3.14 — Notification Worker Runtime & Concurrency Integration

## Purpose

Exercise the database behaviors on which the editorial notification worker relies using a real, disposable PostgreSQL 17 service in GitHub Actions. This phase extends the Phase 3.13 harness; it does not provision hosted Supabase resources.

## What CI now tests

- Two independent PostgreSQL sessions attempt the worker's compare-and-set claim against the same queued row. The first session holds its row lock briefly; the second waits and must return no claimed row after the first commits.
- A stale lease token cannot complete a job after ownership changes; the current token can.
- An expired processing lease is requeued and its old lock token/timestamp are cleared.
- The fifth claimed attempt transitions to terminal failure, matching the worker's five-attempt limit.
- The migration's partial unique index rejects a second notification carrying the same `editorial_outbox_id`.

The test uses synthetic UUIDs and one disposable queue row. The PostgreSQL service is destroyed with the CI job.

## Scope and interpretation

This is real PostgreSQL integration coverage of the queue's compare-and-set, lease, retry-state, and deduplication contracts. The competing claim uses two separate `psql` connections and validates the worker's update predicate (`id`, `status='queued'`, and expected `attempts`) under row-lock contention.

It is **not** an invocation of the deployed Deno Edge Function or a full Supabase runtime test. It does not exercise Supabase Auth JWTs, PostgREST request behavior, Edge Runtime secrets, network failures, real preference lookups, or an outbound notification provider. The worker remains undeployed and delivery remains disabled.

## Run locally against a disposable PostgreSQL database

After applying the Phase 3.13 bootstrap and outbox migration to a throwaway PostgreSQL database:

```bash
PGHOST=localhost PGPORT=5432 PGUSER=postgres PGDATABASE=postgres \
  PGPASSWORD=postgres bash supabase/tests/phase-3.14-worker-concurrency-integration.sh
```

Do not point this script at production or a shared database. It creates synthetic queue and notification rows and is designed for an ephemeral test database.

## Safety boundaries

- No hosted Supabase project or branch is contacted or modified.
- No production migration is applied.
- No Edge Function is deployed or invoked.
- No worker secrets or schedules are configured.
- No email, push, or in-app notification is sent to a real user.
- No paid staging infrastructure is created.
