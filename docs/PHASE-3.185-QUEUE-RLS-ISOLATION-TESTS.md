# Phase 3.185 — Queue RLS Isolation Tests

**Status: disposable PostgreSQL test only. No Supabase project was connected or modified.**

This phase exercises PostgreSQL row-level security and least-privilege read access in a fresh ephemeral PostgreSQL 16 service container in CI.

## Tested policy shape

- `queue_operations.user_id` is the row owner.
- RLS is enabled and forced.
- Authenticated SELECT policy compares the row owner with `auth.uid()`.
- Authenticated receives SELECT only.
- Anonymous receives no table privileges.
- No write policy or write grant exists.

The SQL defines a minimal local `auth.uid()` test shim that reads `request.jwt.claim.sub`. It is a test fixture, not a Supabase deployment script. It does not reproduce Supabase JWT signature verification; Phase 3.184 models the separate trusted token-verification boundary.

## Assertions

1. Account A sees only A's queue row.
2. Account B sees only B's queue row.
3. Switching JWT subject in the same database session switches visible rows.
4. Authenticated INSERT, UPDATE, and DELETE are denied.
5. Anonymous SELECT is denied.
6. All fixture DDL and data are rolled back at test end.

## Important limitations

- This is a PostgreSQL policy mechanics test, not a live Supabase test.
- It does not validate the actual production schema, existing grants, Data API exposure, deployed RLS policies, JWT issuer/audience configuration, or Supabase Auth session behavior.
- It does not prove that a future Edge Function uses a user-scoped client. The deployed implementation must pass the verified user's token through to PostgREST and must not use service-role credentials for this read path.
- No production or staging database changes occur. A separate staging Supabase project remains required for real integration tests.
