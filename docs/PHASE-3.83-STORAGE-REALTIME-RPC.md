# Phase 3.83 — Storage, Realtime and RPC authorization

**Status: synthetic disposable PostgreSQL fixture integrated into CI; awaiting a fresh pull-request validation run.**

## Coverage
- Private media objects are isolated by bucket and first path segment matching the authenticated user's UUID.
- Anonymous users cannot read private media objects.
- Creators can update their own object metadata but cannot update or upload into another creator's folder.
- Realtime database-change visibility is represented by the underlying table SELECT policy: a subscriber can select only its own event rows.
- RPC example uses `SECURITY INVOKER`, explicit caller-ID equality, owner-scoped RLS, and an explicit EXECUTE grant only to authenticated users.
- RPC callers cannot request another user's private record.
- Fixture is transactional; runner checks rollback removes the synthetic schema.

## Limits
This is a PostgreSQL policy simulation, not a test against Supabase Storage API, Realtime websocket transport, publication configuration, or deployed RPCs. Realtime websocket delivery and private Broadcast channel authorization remain unverified. Actual Storage bucket policies, object grants, function definitions and grants in the hosted project remain **NOT VERIFIED**. No production database was queried or changed.
