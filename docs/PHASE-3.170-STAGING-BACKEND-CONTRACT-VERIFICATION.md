# Phase 3.170 — Staging Backend Contract Verification

## Outcome
This phase adds a read-only PostgreSQL catalog evidence query and automated guard tests. It does **not** provision or connect to a staging backend, and it does not change production.

## Verified repository contract
The authoritative design reference is Phase 3.149:
- Parent playlist table: `cr_podcast_playlists_v5`.
- Membership table: `cr_podcast_playlist_items_v5`.
- Episode identity: `podcast_episodes.id`.
- Protocol: `episode-playlist-sync/v1`.
- Six actions: create, update, add, remove, reorder, delete.
- Existing-playlist operations carry a positive expected revision; create receives a server-generated UUID.
- Owner identity must come from the verified Auth JWT, never a caller-supplied owner field.
- Reorder, idempotency, revision comparison, and mutation must be transactional.

These are repository design contracts, not claims about the currently deployed database.

## Catalog evidence query
File: `supabase/staging/phase-3.170-catalog-verification.sql`

Run the single SELECT statement only in the SQL editor for a separately provisioned staging project. It returns one JSON evidence object containing:
- Presence and RLS flags for the three expected tables.
- Column names, data types, nullability, and defaults.
- Constraints and FK definitions.
- RLS policies and predicates.
- Table grants for API roles.
- Candidate playlist/episode functions, signatures, security mode, function settings, and role EXECUTE checks.

It does not read table rows, Auth users, tokens, or application content. It performs no writes. Review output manually; a candidate function name is not proof that it implements the contract.

## Production inspection limitation
A read-only catalog inventory attempt against the connected production project timed out at the Supabase tool layer. No production SQL succeeded, and no production data or schema was changed. Therefore, deployed columns, policies, grants, constraints, and RPC signatures remain **unverified**. The project inventory shows only the existing production project; no separate staging project was available in the connected account.

## Automated checks
Deno tests statically verify that the catalog script is read-only, includes the intended catalog evidence, and does not select user rows or credentials. These tests do not execute PostgreSQL and do not prove the live schema.

## Next gate
A separate staging project/backend must exist before the query can be run. Capture its JSON output and compare it with Phase 3.149, then run the disposable PostgreSQL adversarial acceptance matrix (auth, ownership, RLS, replay, key misuse, concurrency, atomic rollback, reorder, tombstones, and rate limits).

**Production remains NO-GO.** No migrations, RPC deployment, grants, policies, settings, production integration, or feature activation are authorized by this phase. Production inspection, if retried, must remain read-only. A future production cutover still requires explicit approval.
