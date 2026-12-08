# Phase 3.160 — v5 Playlist Server RPC Prototype

**Status: six-operation disposable PostgreSQL prototype implemented. Production remains NO-GO.**

## Scope

This prototype adapts the Phase 3.150 transaction engine to the actual Listener Studio v5 parent/membership relation names confirmed in Phase 3.158:
- `cr_podcast_playlists_v5`
- `cr_podcast_playlist_items_v5`

The SQL runs in isolated `phase3160`, `phase3160_private`, and `phase3160_auth` schemas inside a transaction that ends with ROLLBACK. It is not a hosted Supabase migration or RPC deployment.

## Six actions

| Action | Prototype behavior |
|---|---|
| `playlist.create` | Server-generated UUID, private by default from Listener Studio payload, revision 1 |
| `playlist.update` | Complete name/description/visibility replacement; updates timestamp |
| `episode.add` | Published synthetic episode validation, capacity 500, duplicate membership no-op |
| `episode.remove` | Deletes membership and compacts positions in one transaction; nonmember no-op |
| `episode.reorder` | Requires exact unique complete membership set; one set-based update |
| `playlist.delete` | Tombstones parent, increments revision, rejects later mutations |

The membership relation deliberately has no unique position constraint, matching the catalog inventory. Reorder is a single SQL UPDATE statement; it does not depend on a constraint absent from production.

## Protocol and security

- Canonical protocol `episode-playlist-sync/v1`, snake_case acknowledgement/conflict envelopes.
- Owner comes from the synthetic JWT claim via `phase3160_auth.uid()`; no client owner argument.
- Both RPC prototypes are `SECURITY INVOKER`, fixed search paths, and execute granted only to authenticated.
- Owner-scoped idempotency uses a private schema ledger keyed by `(user_id, operation_id)`; advisory transaction locks serialize exact replays and altered-key reuse.
- Playlist row locks serialize mutations and expected revisions; stale requests return authorized conflict snapshots.
- RLS isolates owners; public reads only include public non-tombstoned playlists and memberships.
- Existing v5 parent and membership columns, primary key and cascading foreign keys are represented.
- Synthetic episode `published` eligibility is a test stand-in only. Production eligibility must be mapped to the real published-episode view/table before RPC deployment.

## Important limitations found

1. This prototype uses a synthetic `episodes` table. The production catalog eligibility relation and visibility logic are not yet fully mapped.
2. Existing production collaborators are not modeled in this prototype. The confirmed v5 owner model and exact collaborator behavior must be reconciled before any production RPC.
3. It does not implement production rate limiting or RPC transport/error translation.
4. The private ledger retention policy remains undecided.
5. The SQL fixture demonstrates the transaction engine and RLS on disposable PostgreSQL, not hosted Supabase PostgREST behavior, production grants, or browser integration.

## Tests

The workflow runs source contract assertions and executes the SQL against PostgreSQL 17 using only synthetic records. The fixture tests all six operations, create replay and key reuse, no-op membership behavior, revision conflict, unpublished episode rejection, tombstone delayed-write rejection, cross-owner isolation, and anonymous RPC execute denial.

## Release decision

**Prototype implementation: PASS when the dedicated disposable workflow passes.**

**Production deployment and Listener Studio cutover: NO-GO.** The server RPC is not deployed; production migration, exact episode eligibility, collaborators, grants/exposed schema, rate limiting, staging, manual browser validation, accessibility, rollback rehearsal, and explicit approval remain outstanding.

No hosted Supabase writes, DDL, grants, RLS changes, RPC deployments, storage operations, or production activation occurred.
