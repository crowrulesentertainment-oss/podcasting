# Phase 2.7 — Migration Hardening & Test Readiness

**Status:** SQL and browser recovery hardening committed. Static read-back checks completed.
**Branch:** `podcasting-2027`
**Production database changes:** none.
**Feature flag:** `enableRemoteEpisodeDrafts: false`.

## Findings and fixes

### 1. Stale version could create a replacement draft

The prior UPSERT applied its version predicate only to the conflict UPDATE path. If the draft row had been deleted, a client submitting a stale nonzero version could still insert a new row at version 1.

**Fix:** Version 0 now uses `INSERT ... ON CONFLICT DO NOTHING`; any nonzero version uses a conditional UPDATE against the exact expected version and episode base timestamp. A missing or stale row returns SQLSTATE `40001`.

PostgreSQL's documented `ON CONFLICT` behavior distinguishes the insert path from the conflict action; the migration now enforces the expected-version rule explicitly on both paths. See [PostgreSQL INSERT documentation](https://www.postgresql.org/docs/17/sql-insert.html).

### 2. Episode timestamp check had a race window

The prior function read `podcast_episodes.updated_at`, checked it, then wrote the draft. An episode update could commit between the check and the draft write.

**Fix:** The save function now locks the episode row with `FOR UPDATE` while validating its base timestamp and writing the draft. The lock is held until the function transaction completes. See [PostgreSQL explicit locking](https://www.postgresql.org/docs/17/explicit-locking.html).

### 3. Private table defense in depth

**Fix:** The private draft table enables RLS with no client policies. Direct grants remain revoked from `public`, `anon`, and `authenticated`. The RPCs revoke execute from all three and explicitly grant it only to `authenticated`.

This does not replace the requirement to inspect the actual function owner and its effective privileges in an isolated database. The functions remain SECURITY DEFINER because the client has no direct table privileges; their bodies perform explicit authentication and podcast-manager authorization.

### 4. Browser-local recovery on failed discard

**Fix:** Creator Studio now attempts remote deletion before removing the local recovery copy. If remote deletion fails, the local draft is retained and the error message explains that recovery copy remains available. The discard button is disabled while the operation is in progress.

## Updated artifacts

- `supabase/drafts/20261203_episode_drafts.sql` — version-safe save paths, episode row lock, RLS enabled.
- `supabase/drafts/20261203_episode_drafts.verify.sql` — checks table RLS, RPC ownership, execute ACLs, and direct table grants.
- `supabase/drafts/20261203_episode_drafts.preflight.sql` — read-only preflight/postflight checks.
- `assets/js/creator-workspace.js` — preserves local recovery on remote discard failure.
- `docs/PHASE-2.4-SERVER-DRAFT-PERSISTENCE.md` — updated architecture and hardening notes.

## Validation performed

- Read back changed files from the GitHub branch after commits.
- Confirmed version-zero INSERT and nonzero conditional UPDATE branches exist.
- Confirmed episode row lock exists before timestamp validation.
- Confirmed RLS enablement and explicit client privilege revocations exist.
- Confirmed discard removes the local copy only after successful remote deletion.
- Confirmed production database still has no draft table or draft RPCs.
- Confirmed remote draft feature flag remains disabled.

## Not yet validated

- PostgreSQL execution of the migration in an isolated project.
- Actual JWT role tests and SQLSTATE assertions.
- Function owner / effective table privilege check after migration.
- Browser end-to-end save, reload, conflict, and discard tests.

No production schema, data, grants, policies, triggers, functions, Auth, or Storage settings were changed. Do not move this draft SQL into `supabase/migrations/` or enable the client feature flag until isolated tests pass and production deployment is separately approved.

## Next milestone — Phase 2.8

Build an automated SQL regression harness and a browser-level test checklist for version-zero inserts, concurrent updates, stale episode timestamps, role isolation, remote save/reload/discard, and local recovery. Run it only against a healthy disposable Supabase environment.
