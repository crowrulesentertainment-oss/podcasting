# Phase 3.95 — Expanded Zero-Cost Security Regression Coverage

**Status: implementation added; CI verification pending.** This phase adds adversarial negative cases to the existing disposable PostgreSQL suite. It does not authorize hosted Supabase access or deployment.

## Added regression cases

The new phase395 fixture uses synthetic Alice/Bob identities and a private-object table with owner and object-path checks. It verifies:

- Anonymous roles cannot read private objects.
- Alice sees only Alice's object.
- Alice cannot insert an object owned by Bob.
- Alice cannot rewrite her object path into Bob's namespace.
- Alice cannot update Bob's object, even when she knows its identifier.
- The fixture is wrapped in a transaction and rolled back.

## Execution boundary

- Runs only against the GitHub Actions postgres:17 disposable service.
- Uses synthetic data and a dedicated temporary schema.
- No hosted Supabase URL, token, service-role key, or account credential is used.
- No migrations or production database objects are changed.
- This PostgreSQL fixture tests representative SQL RLS behavior; it does not prove Supabase Storage API behavior or hosted policy deployment.

## Acceptance

Phase 3.95 is verified only when both the Deno contract test and disposable PostgreSQL execution step pass in the same GitHub Actions run.
