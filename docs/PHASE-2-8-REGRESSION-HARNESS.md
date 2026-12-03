# Phase 2.8 — Automated SQL Regression Harness & Creator Studio Testing

**Status:** Harness and browser test plan committed; execution requires a disposable Supabase project.
**Branch:** `podcasting-2027`
**Production changes:** none. No migration, RPC, RLS, Auth, Storage, or feature-flag changes.

## SQL regression harness

Run `supabase/drafts/20261203_episode_drafts.regression.sql` only after applying the draft migration to an isolated test project. Before execution, replace the four fixture UUIDs and timestamp in the configuration INSERT:

- `episode_id`: existing test podcast episode.
- `creator_id`: user authorized by the existing `private.can_manage_podcast()` helper.
- `manager_id`: optional, distinct authorized manager/collaborator; leave NULL to skip.
- `outsider_id`: authenticated user not authorized for that podcast.
- `episode_updated_at`: exact current timestamp from the fixture episode.

The harness runs inside a transaction and rolls back its draft writes. It tests creator create/read/update/delete, version advancement, stale-version conflict (`40001`), stale episode-base rejection (`40001`), deleted-draft resurrection rejection (`40001`), unsupported-field rejection (`22023`), outsider denial (`42501`), anonymous denial (`42501`), optional manager per-user isolation, and unchanged episode `updated_at`.

The harness requires a database-owner session because it switches to `authenticated` and `anon` roles and calls the SECURITY DEFINER RPCs as simulated JWT subjects. It does not create users or episodes. Never populate it with production identifiers or execute it on production.

## Concurrency test (two independent sessions)

A single transaction cannot prove a real inter-session race. In a disposable project, use two authenticated sessions for the same creator and episode:

1. Both sessions load the same draft version and episode `updated_at`.
2. Session A saves with expected version N and holds its transaction open.
3. Session B attempts a save with the same expected version N.
4. Commit A; B must either wait and then fail with SQLSTATE `40001`, or fail with that conflict after the row lock resolves.
5. Reload in B; it must observe version N+1. A retry using N+1 should succeed.
6. Repeat with a changed episode `updated_at`; the stale base timestamp must fail with `40001`.

Record SQLSTATEs and both session outcomes. Do not treat a sequential stale-version test as proof of concurrency correctness.

## Creator Studio browser regression checklist

Run against a disposable project with the remote-draft feature flag enabled only in the isolated test build:

- [ ] Sign in as creator; open an editable episode; verify remote draft load state.
- [ ] Change title, description, show notes, transcript, tags, and chapters; save; reload; confirm all six fields persist.
- [ ] Open the same episode in two tabs; save in tab A; stale save in tab B shows a conflict and does not overwrite A.
- [ ] Change the underlying episode timestamp between load and save; verify conflict and reload guidance.
- [ ] Disconnect network before save; verify clear error and local recovery remains available.
- [ ] Restore network; retry save; reload and verify recovered content.
- [ ] Discard a remote draft; confirm remote deletion succeeds before the local recovery copy is removed.
- [ ] Simulate remote delete failure; verify the local recovery copy remains and discard is not reported as successful.
- [ ] Confirm non-members cannot load, save, or delete; confirm manager and creator drafts remain isolated by user.
- [ ] Confirm draft operations do not publish, schedule, alter media, change access level/status, or update the underlying episode.
- [ ] Verify keyboard access, focus states, disabled/saving states, and responsive layout.

## Acceptance gate

Do not enable `enableRemoteEpisodeDrafts` in production until:
1. The isolated SQL harness passes with real fixture users and an authorized episode.
2. The two-session concurrency test passes.
3. Creator, manager, outsider, and anonymous role tests pass.
4. Browser save/reload/conflict/recovery/discard checks pass.
5. Preflight and postflight ACL/RLS verification SQL pass.
6. A separate production deployment approval is given.

## Current limitation

No healthy disposable Supabase environment is available in the current workflow. The harness is committed but **has not been executed**. Production remains untouched and the remote-draft feature flag remains disabled.
