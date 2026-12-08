# Phase 3.171 — Disposable PostgreSQL Integration

## Scope and safety
This phase adds a **test-only PostgreSQL fixture** and an ephemeral GitHub Actions PostgreSQL 16 service. It is not a Supabase staging project and must never be applied to production. The workflow uses only synthetic UUIDs and a throwaway CI database; no production URL, credentials, user rows, migrations, or writes are used.

The fixture defines the expected playlist parent, membership, episode, and idempotency tables; mock `auth.uid()` reads a test-only session setting. RLS is enabled and owner policies are installed. The candidate RPC uses SECURITY INVOKER, an owner-scoped advisory transaction lock for idempotency, a positive revision check, and a canonical snake_case response.

## Implemented integration coverage
- Create with server-generated UUID and revision 1.
- Exact operation replay returns the original acknowledgement.
- Add, reorder, metadata update, remove, and soft delete.
- Stale revision returns a conflict snapshot.
- Unpublished episode rejection.
- Cross-owner mutation rejection.
- Post-delete mutation rejection.

## Important limitations
This is an executable **contract prototype**, not a verified production schema or deployed Supabase RPC. The fixture intentionally does not claim compatibility with live column types, FK behavior, grants, policies, or existing function names. The mock JWT subject setting is not a cryptographic JWT verifier; the CI test harness controls it. The current tests do not yet establish real two-connection race behavior, injected mid-transaction rollback, full payload-key allowlisting, operation-key altered-payload rejection, rate limiting, or a full independent anon-role denial matrix. Those remain follow-up acceptance work.

The SQL is a disposable fixture, not a migration. Never run it against `cevylpnoexugwgygvtgu` or any production database. No Supabase MCP calls are part of this workflow.

## Release decision
**Production: NO-GO.** No production DDL, RPC, grants, RLS changes, client integration, feature flag, dual write, or cutover is included. The legacy Listener Studio writes remain untouched. Separate production approval and fresh read-only schema/security verification remain mandatory.
