# Phase 3.81 — Disposable two-user RLS harness

**Status: implemented as a CI-only synthetic PostgreSQL fixture.** This is a controlled policy-behavior simulation, not evidence about deployed Supabase policies.

## What the harness tests

The fixture creates an isolated `phase381` schema and synthetic Alice, Bob, and active-admin identities. It enables RLS on private parent rows, child rows, the admin directory, and admin events.

- Owner-only collection SELECT, INSERT, UPDATE, and DELETE.
- Forged owner ID on INSERT rejected by `WITH CHECK`.
- Owner transfer blocked by UPDATE `WITH CHECK`.
- Cross-user UPDATE and DELETE affect zero rows.
- Child table authorization follows ownership of its parent collection.
- Non-admin users cannot read admin-only events.
- An active admin can read the synthetic admin event.
- All fixture objects and data are rolled back; the shell wrapper verifies the schema no longer exists.

## How it runs

GitHub Actions runs this SQL against its disposable PostgreSQL 17 service after creating the existing CI-only Supabase-compatible roles. The test does not connect to Supabase, read secrets, or use the production project.

Run locally only against a disposable PostgreSQL database after the Phase 3.13 role bootstrap:

```bash
psql -v ON_ERROR_STOP=1 -f supabase/tests/phase-3.13-local-staging-bootstrap.sql
bash supabase/tests/phase-3.81-two-user-rls.sh
```

## Important limitations

The fixture validates the semantics of representative RLS patterns, not the live policies for the 22 objects listed in Phase 3.80. It does not prove Storage, Realtime, view, RPC, Auth JWT verification, or deployed admin authorization settings. Those require an isolated staging project and object-by-object inspection. The production project was not queried or changed.

**Result status: disposable harness implemented; live RLS acceptance remains NOT VERIFIED.**
