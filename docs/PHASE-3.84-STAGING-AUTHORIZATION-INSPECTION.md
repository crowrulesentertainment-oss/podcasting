# Phase 3.84 — Staging authorization inspection package

**Status: repository package prepared. Live staging inspection has not been run.**

## Why this phase exists
Phases 3.81–3.83 test representative authorization semantics against disposable PostgreSQL. They do not prove that the hosted Supabase project has matching policies, grants, view modes, Storage rules, Realtime publication membership, or function privileges. The repository inventory records one committed migration, so source files alone are not a complete live schema snapshot.

## Required environment gate
Run the SQL file only after a dedicated staging project has been explicitly identified and approved. Confirm the exact project ref in the Supabase Dashboard and independently verify that it is not the production project `cevylpnoexugwgygvtgu`. Never infer environment from a display name. If only production is available, stop: do not run this package there.

## Inspection artifacts
- `supabase/tests/phase-3.84-read-only-staging-inventory.sql` — catalog-only SELECT statements in a read-only transaction, followed by rollback.
- `supabase/tests/phase-3.84-staging-evidence-worksheet.md` — record project identity, query outputs, and unresolved settings without copying user data or secrets.
- `supabase/tests/phase-3.84-staging-inventory.test.ts` — static guard ensuring the inspection package remains read-only and covers the required surfaces.

## Inventory coverage
1. Relation inventory and RLS/FORCE RLS flags across public/private/Storage/Realtime schemas.
2. Policy roles, commands, USING and WITH CHECK expressions.
3. Table/view and sequence grants for anon, authenticated, service_role and PUBLIC.
4. View security-invoker options and definitions for review.
5. Function owners, SECURITY DEFINER flag, function settings/search_path, ACLs and definitions.
6. Role superuser/BYPASSRLS attributes.
7. Storage bucket visibility/limits and Storage schema policies.
8. Realtime publication table membership.
9. Separate manual capture of the Data API exposed-schema allowlist and project ref.

## Evidence worksheet rules
Capture exact project ref, timestamp, inspection role, SQL outputs and Dashboard-only settings. Redact user data, tokens, keys, connection strings and secrets. For every object in the Phase 3.80 acceptance matrix, record: present/absent, grants, RLS state, policies, view/function boundary, expected behavior, and a link to its acceptance test. Unknown or inaccessible evidence must be marked **NOT VERIFIED**, never assumed safe.

## Stop conditions
- Project identity is ambiguous or equals the known production ref.
- Inspection role lacks catalog visibility needed for a complete result.
- Any statement would mutate schema/data or require applying a migration.
- An object differs from the repository-derived matrix; update the matrix before designing a staging mutation.
- Data API exposed schemas, Storage bucket settings, Realtime authorization, or dashboard settings cannot be confirmed.

## Current decision
**Staging authorization inspection: NOT RUN. Production authorization: NOT VERIFIED.** No live project was queried, no schema/grant/policy changed, and no secrets or user data were accessed. This phase adds a query package and process only; it does not create a staging project or authorize production work.
