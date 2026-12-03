# Phase 2.15 — Supabase JWT Claim-Context Compatibility

**Status:** Local integration coverage added; GitHub Actions verification pending.
**Production:** No changes.

## What this phase verifies

The draft RPCs depend on `auth.uid()` to scope draft ownership and creator authorization. The isolated PostgreSQL fixture previously modeled only the legacy individual subject setting. Supabase/PostgREST can also provide the modern `request.jwt.claims` JSON setting.

The fixture's test-only `auth.uid()` now resolves the subject from either representation, preferring the legacy individual claim when present. A dedicated transaction test verifies:

1. JSON claims with a valid authenticated `sub` resolve to the expected UUID.
2. The legacy individual subject claim takes precedence if both forms are populated.
3. Anonymous claims without a subject resolve to NULL.
4. Test changes roll back.

The runner executes this test after migration, ACL, and authorization tests and before the concurrent-writer test.

## Important security boundary

These tests validate the claim-context interface consumed by the SQL functions. They do **not** validate JWT signatures, signing-key rotation, token expiration, issuer/audience validation, GoTrue login, PostgREST gateway behavior, or real Supabase Auth sessions. The disposable PostgreSQL service does not run the Supabase Auth/PostgREST stack.

A real signed-token integration test still requires an isolated local Supabase stack or a separately approved test project. No production credentials or test users were created. No remote project was provisioned.

## Deployment status

The draft migration remains outside `supabase/migrations/`, remote drafts remain disabled, and production has not been modified. Deployment remains blocked pending full local Supabase-stack JWT tests, final CI success, and explicit approval.
