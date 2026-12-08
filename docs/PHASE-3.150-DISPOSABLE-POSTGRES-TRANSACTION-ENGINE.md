# Phase 3.150 — Disposable PostgreSQL Transaction Engine

**Synthetic CI fixture only. Not production SQL.**

## Implemented

- Isolated `phase3150` and `phase3150_auth` schemas.
- SECURITY INVOKER functions for server-generated playlist creation and all five existing-playlist mutations.
- Owner identity derived from a verified-role JWT claim via the isolated auth helper; no owner ID is accepted from the client.
- Owner-scoped RLS on playlists, episode memberships, and operation ledger.
- Advisory-lock idempotency scoped to owner and operation UUID.
- Canonical `episode-playlist-sync/v1` snake_case acknowledgements and conflict snapshots.
- Positive revision checks and atomic membership reorder.
- Published-episode enforcement, 500-item capacity, playlist tombstones.
- No-op duplicate add/remove do not increment revision.
- Exact operation replay returns the stored response; altered replay payload is rejected.
- Anonymous execute privileges are revoked.

## Synthetic acceptance coverage

The PostgreSQL fixture executes create, exact replay, idempotency-key misuse, add, duplicate add, reorder, stale-revision conflict, metadata update, remove, no-op remove, delete, post-delete rejection, unpublished episode rejection, cross-owner isolation, and anonymous privilege checks.

The fixture is enclosed in a transaction and ends with `ROLLBACK`. It uses synthetic UUIDs and local schemas only. GitHub Actions provisions a temporary PostgreSQL 17 service and disposable roles.

## Scope limitations

- This phase does not yet execute multi-session concurrent race tests; those are a required next validation step.
- This fixture is a contract prototype, not a migration or hosted Supabase schema proposal.
- Production schema, RLS, grants, RPCs, storage, and Listener Studio are untouched.
- The existing Listener Studio direct-write paths remain production's only writer; feature flag stays OFF.
- No production integration, dual-write, or automatic fallback is enabled.
