# Phase 2.30 — Team Workspace Activation Readiness & Production Safety

**Status:** Readiness package and CI gates committed; final verification against the latest branch commit is pending.
**Activation decision:** NOT APPROVED. This phase does not deploy or activate team workspace features.
**Production impact:** None. No production Supabase connection, migration, data write, policy change, or feature-flag change is part of this work.

## Scope

Phase 2.30 prepares the Phase 2.26–2.29 team workspace stack for a separately reviewed activation decision. It adds:
- A read-only SQL preflight for candidate environments.
- A static source/configuration guard that checks migration/rollback pairs, verifies the remote draft feature flag remains off, and rejects privileged browser secrets.
- PostgreSQL CI integration that runs both preflights against a disposable PostgreSQL database.
- A migration and rollback order, explicit stop conditions, and an operational sign-off checklist.

## Migration sequence

Apply only to a disposable/candidate database, in this exact order:

1. Existing Phase 2.0–2.25 draft dependencies and bootstrap fixtures.
2. Phase 2.26 — workspace role administration and role history.
3. Phase 2.27 — role-aware permission enforcement.
4. Phase 2.28 — invitations and membership lifecycle.
5. Phase 2.29 — manager audit timeline and access-review snapshot.

Do not replay this stack against production by running the CI script. The CI script expects the disposable PostgreSQL fixture and intentionally rolls all draft objects back at the end.

## Phase 2.29 correction

The initial Phase 2.29 draft had malformed cursor-guard text and an incomplete audit-event email projection. Those issues have been corrected:
- Cursor validation is now normal SQL and requires both cursor fields together.
- Membership audit events join the invitation record and account record for the target email.
- Role audit events resolve the target account email.
- Regression coverage checks the invitation email projection, cursor pairing, and cursor advancement.

The repaired draft must pass the complete PostgreSQL integration workflow before it can be considered verified.

## Read-only candidate preflight

Run `psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/drafts/20261203_phase_2_30_activation_preflight.sql` only against an isolated candidate environment after Phases 2.26–2.29 have been applied there.

The preflight checks:
- Required private role, invitation, and audit tables exist.
- RLS is enabled on each private table.
- `anon` and `authenticated` have no direct table read/write privileges.
- All required workspace RPCs exist, are SECURITY DEFINER, owned by postgres, and pin `search_path=pg_catalog`.
- Authenticated callers have RPC execute permission; anon and PUBLIC do not.
- The private permission helper is not client-executable.

The SQL contains no DDL or DML. A missing object or failed security condition raises an error and blocks readiness.

## Static source/configuration gate

Run `bash tests/postgres/phase-2-30-static-preflight.sh` from the repository root. It verifies:
- Phase 2.26–2.29 SQL draft and rollback files are present.
- `enableRemoteEpisodeDrafts` remains `false` in browser configuration.
- Browser JavaScript contains no service-role or Supabase secret key patterns.
- The activation preflight SQL contains no write/DDL statements.

## Rollback order

For a candidate environment, rollback in reverse dependency order:
1. Phase 2.29 audit RPCs.
2. Phase 2.28 invitation RPCs and membership/invitation tables.
3. Phase 2.27 permission helper and role-aware RPC replacements.
4. Phase 2.26 role RPCs and role/audit tables.
5. Earlier Phase 2.25 and episode-draft dependencies only when the candidate was created exclusively for this integration suite.

Use the matching `*.rollback.sql` files. Never run a rollback against production without a separately approved recovery plan and a verified backup.

## Activation checklist — all items required

- [ ] PostgreSQL CI passes on the exact candidate commit, including Phase 2.29 regression, ACL, and rollback checks.
- [ ] Creator Studio unit and browser workflows pass on the exact candidate commit.
- [ ] Read-only candidate preflight passes.
- [ ] Supabase production schema and migration history are inventoried before any proposed deployment.
- [ ] Production backups and a tested restore path are confirmed.
- [ ] Auth/RLS behavior and existing member ownership are reviewed against real production-shaped records.
- [ ] Invitation acceptance is tested with the intended email identity and existing member-profile requirements.
- [ ] Manager, producer, editor, reviewer, and viewer permission cases are independently verified.
- [ ] Open task/review reassignment and revocation safeguards are tested.
- [ ] Browser feature flag and rollout/rollback plan are reviewed.
- [ ] Explicit owner approval is recorded before any production migration or feature-flag activation.

A failed or unchecked item means **NO-GO**. CI success alone does not authorize production deployment.

## Current operating safeguards

- `assets/js/config.js` keeps `enableRemoteEpisodeDrafts:false`.
- Remote draft, review, task, team invitation, and audit RPC calls remain behind the existing feature gate.
- Invitations are manually shared; no email provider or delivery automation is activated.
- No paid services, workers, cron jobs, or third-party delivery systems are introduced.
- No production Supabase changes have been made by Phase 2.30.
