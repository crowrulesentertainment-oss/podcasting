# Phase 2.38 — Isolated PostgREST HTTP Authorization

**Status:** PASS — isolated PostgREST HTTP authorization passed on December 5, 2026. The fixture supports both legacy and JSON JWT subject claim settings and uses an explicit `$function# Phase 2.38 — Isolated PostgREST HTTP Authorization

 SQL delimiter.
**Branch:** `podcasting-2027`
**Production:** NO-GO; no production changes.

## Objective

Move beyond SQL privilege checks and exercise the Phase 1.8 catalog-hardening draft through actual HTTP requests handled by PostgREST. This job uses an isolated PostgreSQL 17 service and a disposable PostgREST container. It does not connect to the production Supabase project, production PostgREST endpoint, or production data.

## Candidate files

- `tests/postgres/phase-2-38-postgrest-fixture.sql` creates synthetic schema-shaped catalog tables, RLS policies, two creator identities, and public/premium/draft fixtures; it applies the existing Phase 1.8 draft.
- `tests/postgres/phase-2-38-postgrest-api.sh` signs test-only JWTs and asserts HTTP-level access behavior.
- `.github/workflows/podcasting-candidate-validation.yml` adds a separate PostgreSQL 17 + PostgREST service job.

## HTTP acceptance matrix

1. Anonymous JWT can read the safe episode catalog.
2. Only the free, published, active episode under a published parent is returned.
3. Anonymous projection of `audio_url` is rejected.
4. Anonymous projection of `author_email` is rejected.
5. An authenticated creator can read their own draft.
6. That creator cannot read another creator's draft.
7. A second creator can read their own draft but not the first creator's draft.

The JWT signing secret and database password are synthetic CI-only values. No production credentials or service-role keys are used.

## Limits and remaining review

This is a focused contract harness, not a full clone of Supabase Auth, PostgREST configuration, deployed Edge Functions, Storage, or the production schema. The test verifies role switching and RLS/column privileges over HTTP, but does not prove the production catalog's every legacy consumer is compatible. The production schema and policy definitions must still be reconciled with the synthetic contract before any application.

## Safety

- The candidate migration remains under `supabase/drafts/`.
- No production SQL, grants, RLS, Storage, Auth, Edge Function, secrets, or configuration were changed.
- No production activation is implied by a passing candidate job.
