# Phase 3.74 — Disposable Staging Inspection Verification

**Status:** CI verification fixture added; live staging inspection not performed  
**Branch:** main  
**Database target:** ephemeral PostgreSQL 17 service in GitHub Actions only  
**Production impact:** none

## Objective

Exercise representative PostgreSQL catalog, grants, row-level security, and function-execution checks that support the Phase 3.73 read-only inspection pack. The test validates that the inspection concepts can detect known-good metadata and reject unsafe access patterns in a controlled fixture.

This is not a substitute for inspecting a real Supabase staging project. It does not validate Supabase Dashboard Data API exposure, actual project configuration, Edge Function deployment, or production grants.

## Files

- `supabase/tests/phase-3.74-staging-inspection-verification.sql` — creates an isolated `phase374` fixture inside a transaction, asserts metadata and privileges, exercises two-user RLS and a SECURITY INVOKER probe, then rolls back.
- `supabase/tests/phase-3.74-staging-inspection-verification.sh` — executes the SQL with `ON_ERROR_STOP` and verifies the fixture schema is gone after rollback.
- `supabase/tests/phase-3.74-staging-inspection-contract.test.ts` — ensures the Phase 3.73 documented SQL blocks remain SELECT-only and that the disposable fixture retains its required security assertions.
- `.github/workflows/editorial-notification-contract.yml` — runs the Deno contract test and PostgreSQL fixture in CI.

## What the fixture verifies

1. **Catalog discovery:** finds a candidate show relation, confirms its UUID primary-key type, and discovers a real foreign key from collection membership to the show catalog.
2. **RLS metadata:** confirms RLS is enabled on parent and child tables and the parent policy binds both USING and WITH CHECK to `auth.uid()`.
3. **Least privilege:** confirms `anon` has no schema/table access, authenticated has the expected table access, and the probe RPC is executable by authenticated but not anon or PUBLIC.
4. **Invoker semantics:** confirms the probe is not SECURITY DEFINER and returns the identity supplied through the transaction-local JWT claim setting.
5. **Two-user isolation:** Alice and Bob each see only their own parent row; Bob cannot see Alice's child membership.
6. **Owner spoofing:** Alice cannot insert a row whose owner_id claims Bob.
7. **Rollback:** the runner confirms the temporary schema no longer exists after the SQL transaction rolls back.

## Interpretation and limitations

- The fixture uses synthetic tables and a minimal `auth.uid()` stand-in. It is not a production schema or a deployable migration.
- The fixture's role grants are intentionally simplified and do not prove effective privileges in a real Supabase project, where ownership, inherited roles, default ACLs, exposed schemas, and dashboard settings also matter.
- The read-only query pack can inventory database metadata, but Data API exposed-schema configuration and manual PostgREST settings still require Dashboard evidence.
- No live Supabase connection is used by this workflow.
- The SQL fixture itself creates objects only inside a transaction and ends with ROLLBACK. The runner additionally checks that the fixture schema is absent.

## CI acceptance

The Phase 3.74 checks are accepted only when:
- the Deno contract tests pass;
- the disposable PostgreSQL fixture completes with `ON_ERROR_STOP`;
- the runner confirms `phase374` was rolled back; and
- the existing notification/collection sync regression jobs remain green.

## Phase conclusion

Phase 3.74 provides repeatable disposable verification of key inspection concepts. It does not authorize or perform staging inspection, migration design, grant changes, RLS changes, Data API changes, or production activation. A real staging project must still be separately identified and approved before running the Phase 3.73 read-only pack.
