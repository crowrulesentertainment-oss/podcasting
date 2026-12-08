# Phase 3.159 — Production v5 Playlist Migration Design

**Status: additive migration proposal and disposable rehearsal only. Production remains NO-GO.**

## 1. Target schema confirmed in Phase 3.158

The only target is the deployed Listener Studio episode-playlist pair:
- `public.cr_podcast_playlists_v5`
- `public.cr_podcast_playlist_items_v5`

This proposal does not merge the other playlist generations. It preserves existing playlist UUIDs, user IDs, episode IDs, metadata, visibility, timestamps, membership primary key, and FK cascade behavior.

## 2. Proposed schema delta

### Parent table
Add:
- `revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0)`
- `deleted_at timestamptz NULL`

Existing rows backfill automatically to revision 1 and remain active (`deleted_at IS NULL`). Do not add a unique constraint on `(playlist_id, position)` in this migration: production inventory did not establish that positions are unique or contiguous today. Atomic reorder can use a single transaction and a two-pass offset update without assuming a new uniqueness invariant.

### Private operation ledger
Create `private.cr_podcast_playlist_operations` (or another verified non-exposed schema) with:
- `user_id uuid NOT NULL`
- `operation_id uuid NOT NULL`
- `playlist_id uuid NULL` (create replay can reference the generated UUID)
- `request jsonb NOT NULL`
- `response jsonb NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT clock_timestamp()`
- primary key `(user_id, operation_id)`

Enable RLS. The owner predicate uses `(select auth.uid()) = user_id` in USING and WITH CHECK. No anon access. The RPC's SECURITY INVOKER execution needs only the minimum ledger schema/table privileges; the ledger schema must not be added to exposed Data API schemas. Retention policy must exceed the maximum offline queue and recovery window; do not add an automatic purge until that window is agreed.

## 3. Authorization and grants

### Existing RLS
Preserve owner authorization through `auth.uid() = user_id` on the parent and parent-ownership EXISTS checks on memberships. Public reads must remain available for public, non-deleted playlists and their items. Owner and public policies must additionally exclude `deleted_at IS NOT NULL` rows; child policies inherit the parent tombstone check.

### Anonymous table grants
Phase 3.157/3.158 catalog inspection found anon DML grants on both v5 tables, but no anon DML RLS policies. Candidate least-privilege delta:
- retain anon SELECT on parent and membership (RLS still limits rows to public playlists);
- revoke anon INSERT, UPDATE, DELETE, REFERENCES, TRIGGER and TRUNCATE;
- retain authenticated DML needed by the current direct writer until the separately approved cutover;
- keep the private ledger inaccessible to anon.

This is a proposal, not an instruction to revoke production grants. Before applying, inspect all consumers and the effective Data API exposed-schema configuration. Existing public reads must be tested as anon.

## 4. Deletion semantics: explicit compatibility decision

Today, deleting a v5 parent physically deletes it and cascades membership rows. The sync protocol proposes tombstones to block delayed offline writes and support uncertain-outcome replay. These semantics are not interchangeable.

Proposal:
1. New RPC delete sets `deleted_at`, increments revision once, and records the exact acknowledgement in the ledger.
2. RLS hides tombstoned parent rows and their membership rows from owner/public API access.
3. The existing FK cascade remains unchanged; tombstoning does not delete memberships.
4. A separate, delayed hard-purge job may physically delete expired tombstones only after the replay/recovery retention window and an explicit retention policy are approved.
5. Do not silently change existing direct delete behavior during this schema phase. Action-scoped cutover must be coordinated so the legacy writer cannot bypass tombstones after the RPC is enabled.

## 5. Atomic mutation design

- Lock the owner-scoped parent row with `FOR UPDATE`.
- Serialize `(user_id, operation_id)`; exact request replay returns stored response, mismatched reuse is rejected.
- Compare positive expected revision before mutation.
- Add/remove, membership position compaction, metadata update, revision increment, and ledger write commit atomically.
- No-op membership operations do not increment revision.
- Reorder validates the submitted UUID list is the complete unique current membership set. Update positions in one transaction. Since no production unique-position constraint was verified, use a safe two-pass offset (move current positions above the maximum, then assign 0..N-1) or an equivalent collision-free update. Add a unique position constraint only after a read-only duplicate audit and separately approved migration.
- Enforce 500 item capacity while holding the parent row lock.
- Verify episode eligibility against the actual published-episode model; the synthetic published flag is not a production implementation.

## 6. Migration order and rollback

1. Reconfirm live columns, constraints, FK cascade, policies, grants, role privileges, and Data API exposure immediately before any production change.
2. Take a recoverable backup/snapshot and rehearse on disposable PostgreSQL with a production-shaped schema.
3. Apply additive columns and private ledger first; verify every existing row is revision 1 and no IDs or memberships changed.
4. Apply RLS tombstone policy changes and least-privilege grants only after consumer compatibility is reviewed.
5. Deploy the server RPC separately; verify function execute privileges and SECURITY INVOKER behavior.
6. Keep Listener Studio direct writes as the only writer until a separately approved, action-scoped cutover. No dual-write and no silent fallback.
7. Rollback before cutover: drop only newly added policies/ledger/columns after confirming no RPC or clients depend on them. Once any RPC has written revisions, tombstones, or ledger records, rollback requires a forward-compatible recovery plan; do not blindly drop state.

## 7. Disposable rehearsal evidence

The new PostgreSQL 17 fixture builds synthetic v5 parent and membership tables, seeds legacy rows, applies the additive proposal, and asserts:
- all parent IDs, descriptions, visibility, membership IDs, and order survive;
- revision defaults to 1 and deleted_at defaults NULL;
- original playlist-item FK cascade remains;
- the private operation ledger has owner-scoped RLS and no anon visibility;
- proposed anon DML revocation retains public SELECT;
- tombstoning hides a playlist and its items without deleting membership rows.

This is a migration-shape rehearsal, not a full production RPC, performance, browser, or hosted Supabase staging test.

## 8. Explicit unresolved gates

- Confirm the exact Data API exposed schemas; prior catalog query returned NULL for the relevant PostgREST setting.
- Review every anon/authenticated consumer before grant changes.
- Verify current episode publication/eligibility semantics and collaborator requirements against the v5 schema.
- Decide tombstone retention and hard-purge schedule.
- Implement and test the actual six-action SECURITY INVOKER RPC against these exact tables.
- Run Supabase security advisors, concurrency/stress tests, migration rollback rehearsal, manual browser validation, accessibility review, and staging cutover rehearsal.

**Decision: NO-GO for production migration, RPC deployment, grant changes, or feature activation.** No production schema or data was changed in this phase.
