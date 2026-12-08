# Phase 3.158 — Listener Studio Production Playlist Mapping

**Mapping result: CONFIRMED.** The current production Listener Studio episode-playlist feature uses exactly:
- Parent: `public.cr_podcast_playlists_v5`
- Membership: `public.cr_podcast_playlist_items_v5`

The current UI does not use `podcast_playlists`, `podcast_playlist_items`, or the separate show-collection model for these operations. This corrects the ambiguity left in the Phase 3.157 project-wide inventory.

## 1. Source-of-truth mapping

Reviewed `assets/js/listener-studio.js` on `main`. Existing reads load parent playlists by `user_id`, and child membership by `playlist_id`, ordered by `position`.

| User action | Source location | Production write | Scope / behavior |
|---|---:|---|---|
| Create private playlist | 843–846 | Parent INSERT | Sends `user_id`, name, nullable description, `is_public:false`; database generates UUID |
| Save episode to playlist | 197–205 | Membership UPSERT | Uses `playlist_id`, `episode_id`, calculated position; conflict target `(playlist_id,episode_id)` |
| Reorder episodes | 376–383 | Membership UPSERT loop | Rewrites positions sequentially, one awaited PostgREST write per episode |
| Delete playlist | 403 | Parent DELETE | Filters by playlist ID and signed-in `user.id`; relies on FK cascade for child rows |
| Edit name/description/visibility | 412 | Parent UPDATE | Filters by playlist ID and signed-in `user.id`; returns updated parent fields |
| Remove episode | 428 | Membership DELETE | Filters by playlist ID and episode ID |

**Important behavior:** reorder is not atomic today. If a later item write fails, earlier position writes may already have committed. The future server protocol's single-transaction reorder would improve this, but it must preserve the exact v5 table model and existing playback order.

## 2. Production schema facts re-verified read-only

Catalog inspection of the two exact relations confirmed:

### Parent — `cr_podcast_playlists_v5`
- `id uuid NOT NULL DEFAULT gen_random_uuid()` primary key.
- `user_id uuid NOT NULL`, FK to the Auth user identity with ON DELETE CASCADE.
- `name text NOT NULL`.
- `description text NULL`.
- `is_public boolean NOT NULL DEFAULT true`.
- `created_at`, `updated_at` are timestamptz NOT NULL with `now()` defaults.
- No revision, tombstone, or idempotency columns.

### Membership — `cr_podcast_playlist_items_v5`
- `playlist_id uuid NOT NULL`.
- `episode_id uuid NOT NULL`.
- `position integer NOT NULL DEFAULT 0`.
- `added_at timestamptz NOT NULL DEFAULT now()`.
- Composite primary key `(playlist_id, episode_id)`, preventing duplicate episode membership per playlist.
- FK to `cr_podcast_playlists_v5(id)` ON DELETE CASCADE.
- FK to `podcast_episodes(id)` ON DELETE CASCADE.
- No revision, tombstone, or idempotency columns.

The FK to episodes is essential: this is an **episode** playlist. The client loads playable episodes from `podcast_public_episodes` and the canonical episode IDs, not show IDs, are stored in membership rows.

## 3. Current authorization observations

Read-only policy inspection confirmed:
- Parent owner ALL policy: `auth.uid() = user_id` in both USING and WITH CHECK.
- Parent public SELECT policy: only public playlists, excluding the current user's own playlist rows from that public policy.
- Membership owner ALL policy: verifies ownership by EXISTS against the parent playlist and `auth.uid()`.
- Membership public SELECT policy: only items whose parent is public, excluding the current user's own parent playlist from that public policy.

The UI additionally applies `user_id` filters on parent reads, updates, and deletes. Child operations rely on the membership RLS policy's parent-owner check.

### Grant concern remains open

The catalog still reports anon DML grants (INSERT/UPDATE/DELETE and ancillary privileges) on these two v5 tables, while the observed RLS policies grant anon only SELECT behavior. This is an excessive privilege surface, but no anonymous write policy was found. Do not revoke grants in this mapping phase. A least-privilege plan must be reviewed separately for compatibility and explicit approval.

## 4. Six-operation protocol mapping

| Protocol action | Existing v5 mapping | Future server behavior |
|---|---|---|
| `playlist.create` | Parent INSERT | Generate UUID server-side; preserve private default and nullable description |
| `playlist.update` | Parent UPDATE | Preserve name, description, public/private visibility and updated timestamp |
| `episode.add` | Membership UPSERT | Enforce parent ownership and published/available episode eligibility |
| `episode.remove` | Membership DELETE | Enforce parent ownership and membership identity |
| `episode.reorder` | Sequential membership UPSERT loop today | Replace with complete-set validation and one atomic position update |
| `playlist.delete` | Parent DELETE + cascade | Preserve user-visible deletion and child cleanup; tombstone semantics require a reviewed design because current schema physically cascades |

## 5. Migration compatibility constraints

1. Keep the v5 parent and membership tables as the canonical source of existing playlists.
2. Do not migrate or merge `podcast_playlists`, `podcast_playlist_items`, or `community_collections` into this feature.
3. Preserve existing playlist UUIDs, episode UUIDs, public/private visibility, names, descriptions, timestamps, and ordering.
4. Preserve the composite membership key and existing FK cascade behavior unless a separately reviewed migration changes it.
5. Reconcile the protocol's soft-delete/tombstone requirement with the current physical parent DELETE + cascading child delete. Do not silently replace a destructive behavior with a tombstone or vice versa.
6. Add revision and idempotency support only through a migration designed against these exact v5 tables, with rollback and compatibility testing.
7. Keep existing direct PostgREST writes as the only production writer until a separately approved action-scoped cutover. No dual writes or silent fallback.

## 6. Release decision

**Production table mapping: PASS.** The exact deployed Listener Studio parent and membership relations and all six current direct write paths are now identified.

**Production sync integration: NO-GO.** The server RPC is not deployed; revision/idempotency/tombstone semantics do not exist in production; broad anon grants require a separately reviewed least-privilege decision; and browser validation/cutover gates remain outstanding.

## 7. Safety boundary

This phase performed source inspection and read-only catalog metadata queries only. It did not select playlist row contents or user data. No production SQL writes, DDL, migrations, RPCs, grants, revokes, RLS policy changes, settings changes, storage operations, or feature activation occurred.
