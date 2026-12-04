# Phase 2.35 — Candidate Security Remediation Test Matrix & Disposable Database Compatibility Harness

**Status:** Synthetic candidate security matrix added to the disposable PostgreSQL integration suite; remote CI execution pending.  
**Branch:** `podcasting-2027`  
**Scope:** Candidate-only SQL contract tests. No production changes.

## Objective

Convert the Phase 2.33 production findings and Phase 2.34 dependency map into executable tests without applying remediation to production or asserting that synthetic objects are the live application's schema.

## Added test

`tests/postgres/phase-2-35-security-remediation-matrix.sql`

The script creates a temporary `candidate_security` schema inside the existing disposable PostgreSQL integration database. It uses synthetic records and roles already provisioned by `tests/postgres/bootstrap.sql`, then rolls the entire test transaction back.

### Assertions

| Area | Synthetic scenario | Expected result |
|---|---|---|
| Public catalog | One free published active episode, plus premium, draft, inactive, and unpublished-parent rows | Anonymous and authenticated catalog callers see only the eligible free episode |
| Sensitive columns | `author_email`, `audio_url`, `production_stage` | Anonymous role has no direct column SELECT privilege |
| Audio objects | One public object and two owner-scoped private objects | Anonymous sees public only; each authenticated owner sees public plus their own private object |
| Workspace RPC | Authenticated-session probe | Anonymous lacks EXECUTE; authenticated user can execute and receives session identity |
| Isolation | Synthetic schema, grants, policies, records, and function | All test objects are removed by transaction rollback |

The test is wired into `tests/postgres/run-integration.sh` immediately after the disposable database bootstrap and before the existing draft migrations.

## Safety properties

- Existing fail-closed database guard remains required: `CROWRULES_DISPOSABLE_DB=1`.
- Supabase-hosted database URLs remain rejected by the runner.
- The new SQL operates only in `candidate_security`; it does not modify `public`, `storage`, `auth`, or `private` application tables.
- Test fixtures use reserved `.test` email addresses and synthetic UUIDs.
- The test transaction ends with `ROLLBACK`.
- No production grants, RLS policies, Storage policies, objects, Auth settings, RPCs, secrets, Edge Functions, or feature flags were changed.

## Interpretation and limitations

This is a **security contract test**, not yet a migration against the live Podcasting schema. It proves that the disposable PostgreSQL harness can express and enforce the intended separation between public catalog data, sensitive columns, private audio objects, and authenticated workspace RPCs.

It does not prove that production currently has these protections. In fact, Phase 2.33 recorded contrary production findings. It also does not yet verify the live Storage API's signed URL behavior, RSS enclosure compatibility, or every production function's ACL and SECURITY DEFINER configuration. Those need follow-up candidate integration tests after the real object-to-episode mapping and migration inventory are complete.

The `security_invoker` view test requires PostgreSQL 15 or later; the canonical candidate workflow uses PostgreSQL 16.

## Validation status

- SQL and runner integration committed to `podcasting-2027`.
- The canonical GitHub Actions workflow is configured to run the new matrix as part of the disposable PostgreSQL job on branch push.
- No successful run for this new commit is claimed until the workflow result and job logs are inspected.

## Next phase

**Phase 2.36 — Candidate Migration Design for Public Catalog Grants & Episode Visibility.** Translate the confirmed production findings into a narrowly scoped, reversible candidate migration and catalog regression suite. Keep it unapplied to production and verify compatibility with RSS, Creator Studio, and public discovery before proposing activation.
