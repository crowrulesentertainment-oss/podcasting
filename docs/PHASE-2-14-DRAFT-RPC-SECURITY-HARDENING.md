# Phase 2.14 — Draft RPC Ownership, Security & Authorization Hardening

**Status:** Hardening changes committed; isolated PostgreSQL and browser CI queued.
**Production:** No schema or permission changes were applied.

## Security changes

The draft migration now pins all three SECURITY DEFINER RPCs to `search_path = pg_catalog`. Application objects and auth helpers are already schema-qualified, so public/private/auth schemas are no longer on the privileged function search path.

The migration explicitly assigns the RPCs to the trusted Supabase `postgres` owner. The private draft table is created by the migration executor; in the supported Supabase migration path this is the database owner. The integration verifier now checks:

- all RPCs are SECURITY DEFINER;
- all RPCs have only `pg_catalog` in their configured search path;
- all RPCs are owned by `postgres`;
- the private draft table is owned by `postgres`;
- authenticated may execute RPCs, anon and PUBLIC may not;
- neither client role has direct draft-table privileges;
- RLS is enabled on the private table.

## Authorization coverage

Added an inactive creator fixture with a valid member link and a separate podcast/episode. The test switches to that authenticated identity and verifies the production-shaped creator resolver denies access because the creator profile is inactive.

The suite continues to cover creator ownership, a distinct manager collaborator, outsider denial, per-user draft isolation, optimistic version conflicts, and concurrent stale writers.

## Important limits

The CI fixture is a minimal production-shaped authorization model, not a full clone of the live Supabase project. It does not replace JWT integration against an isolated Supabase project, nor verify every production RLS policy, grant, trigger, or database object. Production rollout remains blocked pending that separate validation and explicit approval.

Remote drafts remain feature-flagged off. The migration remains in `supabase/drafts/` and is not in the active migrations directory.
