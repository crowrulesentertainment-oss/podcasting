# Phase 2.12 — Controlled PostgreSQL Integration Testing & Migration Readiness

**Status:** Disposable PostgreSQL integration suite passed in GitHub Actions on implementation commit `8127f228352b43c3a7e8a95e2f35ac7320adf1cb`. The final documentation-only commit is also queued for CI.
**Branch:** `podcasting-2027`
**Production changes:** none. The job starts an ephemeral PostgreSQL 16 service in GitHub Actions, applies the draft-only SQL there, tests it, and rolls the draft objects back before the job exits.

## What the integration job does

1. Creates isolated `anon` and `authenticated` roles, a minimal `auth.users` table and `auth.uid()` fixture, a minimal podcast episode table, and a test-only creator/manager authorization helper.
2. Applies `supabase/drafts/20261203_episode_drafts.sql` to that disposable database.
3. Verifies the three RPC execute grants, absence of anonymous/PUBLIC execution, private table direct-grant isolation, and RLS enabled.
4. Runs the existing transactional SQL regression harness with fixture creator, manager, outsider, and episode identities. It covers create/read/update/delete, version advancement, stale version and stale episode timestamp conflicts, invalid payloads, unauthorized roles, per-user manager isolation, and no episode timestamp mutation.
5. Runs two independent PostgreSQL sessions against the same episode and draft version. Session A commits first; Session B must receive SQLSTATE `40001`. The final stored version and payload must show that the stale writer did not overwrite Session A.
6. Runs the rollback script and confirms the draft table and RPC are absent from the disposable database.

## Run locally

Requires PostgreSQL 16 or compatible and `psql`. Create an empty disposable database and set `DATABASE_URL`:

```sh
DATABASE_URL=postgres://postgres:password@localhost:5432/crowrules_draft_test \
  bash tests/postgres/run-integration.sh
```

The script is destructive to the draft objects in the database named by `DATABASE_URL`. Use a newly created disposable database only. It must never point to production or any database containing real user data.

## Files

- `tests/postgres/bootstrap.sql` — test-only schema and identity fixtures.
- `tests/postgres/verify-acl.sql` — RPC/table privilege and RLS assertions.
- `tests/postgres/seed-concurrency.sql`, `session-a.sql`, `session-b.sql`, `verify-concurrency.sql` — two-session race test.
- `tests/postgres/run-integration.sh` — orchestrates migration, regression, concurrency, and rollback.
- `.github/workflows/draft-postgres-integration.yml` — ephemeral PostgreSQL 16 CI service.
- `supabase/drafts/20261203_episode_drafts.regression.sql` — transactional role and validation regression.

## Important limits

The fixture helper now mirrors the inspected production creator/member/podcast relationship and `private.can_manage_podcast(uuid)` logic, including creator resolution through `members.user_id` and manager access through `podcast_creators.can_manage`. It still does not reproduce the full production Podcasting schema, real Supabase Auth JWT verification, deployed function ownership, production grants, triggers, or every production role path. A passing run proves the migration behaves against this isolated contract; it does not authorize production deployment.

The remote-draft feature flag remains disabled. The SQL remains outside `supabase/migrations/`. Do not merge or apply it to production until a separately approved controlled Supabase environment verifies the actual helper, owner privileges, RLS/ACL behavior, and real creator/manager/outsider JWTs. Production rollout requires a separate explicit approval.
