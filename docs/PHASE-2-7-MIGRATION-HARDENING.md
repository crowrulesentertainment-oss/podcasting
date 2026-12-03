# Phase 2.7 — Migration Hardening & Test Readiness

**Status:** SQL and browser recovery hardening committed. Static read-back checks completed.
**Branch:** `podcasting-2027`
**Production database changes:** none.
**Feature flag:** `enableRemoteEpisodeDrafts: false`.

## Findings and fixes

1. **Stale version insert:** Version 0 now uses `INSERT ... ON CONFLICT DO NOTHING`. Nonzero versions use a conditional UPDATE against the exact expected version and episode timestamp. A stale version cannot recreate a deleted draft.
2. **Episode timestamp race:** The save function locks the episode row with `FOR UPDATE` while checking its base timestamp and writing the draft.
3. **Private table defense:** The private table enables RLS with no client policies. Direct table grants are revoked from `public`, `anon`, and `authenticated`. RPC execution is revoked from those roles, then granted only to `authenticated`.
4. **Browser recovery:** Creator Studio attempts remote deletion before removing its local recovery copy. If remote deletion fails, the local copy remains.

PostgreSQL documents the separate INSERT and conflict-action paths in [INSERT](https://www.postgresql.org/docs/17/sql-insert.html) and row-level locks in [Explicit Locking](https://www.postgresql.org/docs/17/explicit-locking.html).

## Updated files

- `supabase/drafts/20261203_episode_drafts.sql`
- `supabase/drafts/20261203_episode_drafts.verify.sql`
- `supabase/drafts/20261203_episode_drafts.preflight.sql`
- `assets/js/creator-workspace.js`
- `docs/PHASE-2.4-SERVER-DRAFT-PERSISTENCE.md`

## Validation status

- Static GitHub read-back checks are being completed.
- Production catalog checks confirm the draft table and all three draft RPCs remain absent.
- The remote draft feature flag remains disabled.
- PostgreSQL execution, JWT role tests, and browser end-to-end tests remain blocked by the lack of a healthy isolated Supabase project.

No production schema, data, grants, policies, triggers, functions, Auth, or Storage settings were changed. Do not apply the draft SQL or enable the feature flag until isolated tests pass and production deployment is separately approved.

## Next milestone — Phase 2.8

Build an automated SQL regression harness and browser-level test checklist for version-zero inserts, concurrent updates, stale episode timestamps, role isolation, remote save/reload/discard, and local recovery. Run it only against a healthy disposable Supabase environment.
