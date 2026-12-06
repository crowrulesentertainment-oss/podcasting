# Phase 2.57 — Cross-Account Isolation & Role-Based Workflow Verification

## Objective
Strengthen candidate-only isolation coverage for listener libraries and consolidate the existing guest and creator/team authorization regression gates. This phase does not activate account sync or deploy database changes.

## New candidate regression
Added `tests/postgres/phase-2-57-listener-isolation.sql`, which creates synthetic saved-episode and queue tables inside a transaction in the disposable CI PostgreSQL database. It verifies:
- User A can create their own saved and queue rows.
- User B cannot read User A's rows.
- User B cannot insert rows using User A's owner ID.
- User B cannot update or delete User A's rows.
- User B can create and read their own rows.
- Switching the JWT subject back to User A does not mix the two accounts' rows.
- All candidate objects and rows are rolled back.

The SQL file is now invoked by `tests/postgres/run-integration.sh` after the existing synthetic public-data security matrix.

## Existing related regression coverage
- Guest Lounge owner authorization: `tests/postgres/phase-2-46-guest-lounge-regression.sql`, plus `tests/unit/guest-lounge-owner-authorization.test.js` and `tests/unit/guest-lounge-security-contract.test.js`.
- Creator workspace roles and non-manager/outsider denial: Phase 2.26 role regression and ACL checks.
- Invitation identity, acceptance, cancellation, expiry and revocation: Phase 2.28 invitation regression.
- Role-based permission enforcement: Phase 2.27 regression.
- Listener account-switch guards and opt-out: `tests/unit/listener-account-sync.test.js`.
- Per-account local storage key isolation: `tests/unit/listener-sync.test.js`.

## Important limitations
The new listener regression exercises equivalent owner-only RLS semantics on synthetic candidate tables; it is not a live PostgREST test against the production Supabase project. The guest and team regressions run against disposable candidate fixtures. Browser visibility tests do not replace server-side authorization.

Production User A/User B PostgREST verification, real invited-account flows and real revoked-session checks remain separate release gates. Listener account sync remains unwired to the UI and opt-in remains unavailable/off by default. No production data, schema, RLS, grants, Auth settings, Edge Functions, Storage, secrets or feature flags were changed.

## Validation
The GitHub Actions PostgreSQL workflow must complete successfully on this commit to confirm the new SQL test runs cleanly in CI. Candidate and browser workflow results must also be checked before calling the milestone validated.
