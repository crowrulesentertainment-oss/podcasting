# Phase 2.37 — Production-Shaped Candidate Catalog Migration & Rollback

**Status:** PASS — dedicated PostgreSQL 17 migration/rollback job and canonical disposable PostgreSQL integration job passed on commit `4e420eda7ceb0b15b7af817fce0fbea9df4c0b60`.
**Branch:** `podcasting-2027`
**Production:** NO-GO; no production changes.

## Scope

Phase 2.37 takes the existing Phase 1.8 draft catalog-hardening migration and exercises it against a dedicated schema-shaped disposable PostgreSQL 17 database. It does not copy production data or connect to the production Supabase project.

The test uses the exact existing draft files:
- `supabase/drafts/20261203_public_catalog_hardening.sql`
- `supabase/drafts/20261203_public_catalog_hardening.rollback.sql`

## Candidate fixture and assertions

New test: `tests/postgres/phase-2-37-catalog-migration-rollback.sql`.

It creates synthetic `shows`, `creators`, `podcasts`, `podcast_episodes`, and `podcasting_profiles` tables with the columns referenced by the migration, pre-existing public and authenticated policies, and deliberately broad pre-migration anonymous grants.

The test then:
1. Snapshots table-level and column-level ACLs before migration.
2. Applies the actual Phase 1.8 draft.
3. Checks that anonymous table-wide SELECT is gone from the podcast and episode tables.
4. Enumerates every column in each hardened table and verifies anonymous SELECT exists exactly on the declared allowlist.
5. Checks sensitive podcast and episode fields are not selectable.
6. Executes an anonymous row query and verifies only the free, published, active episode under a published parent is visible.
7. Verifies authenticated table access and the pre-existing creator policy remain.
8. Executes the existing rollback draft.
9. Compares the resulting table and column ACL snapshots to the exact pre-migration snapshot.

This is a production-shaped contract fixture, not a byte-for-byte clone of the entire live schema. It does not validate every deployed legacy client, actual PostgREST HTTP behavior, RSS Edge Functions, playback Edge Functions, or Storage policies.

## CI isolation

The canonical workflow gains a separate `catalog-migration-candidate` job using its own PostgreSQL 17 service database, `crowrules_catalog_candidate`, on a separate port. It does not share the other integration job's database. The job runs only the synthetic fixture and the existing draft migration/rollback.

The ordinary integration job remains on its existing PostgreSQL 16 disposable database.

## Remaining gates

- [x] Confirm the dedicated PostgreSQL 17 CI job passes; exact ACL and policy snapshot comparison succeeded.
- [x] Exact policy-definition snapshot comparison passed.
- [ ] Verify actual deployed legacy browser modules and Edge Function source/configuration.
- [ ] Test real PostgREST anon/authenticated requests against an isolated candidate Supabase project.
- [ ] Review RSS, playback, premium entitlement, and media compatibility.
- [ ] Obtain separate explicit approval before any production change.

## Decision

The migration remains a draft under `supabase/drafts/`. It has not been moved into `supabase/migrations/` and has not been applied to production. No production DDL, DML, grants, RLS, Storage, Auth, Edge Function, secrets, or configuration were changed.
