# Phase 3.114 — Live Production Schema and Repository Contract Verification

**Date:** 2026-12-07  
**Branch:** `main`  
**Project inspected:** CrowRules Podcasting production project `cevylpnoexugwgygvtgu` (`crowrulesentertainment`)  
**Inspection type:** read-only catalog queries only  
**Decision:** **NO-GO for Listener Studio collection-sync implementation or activation**

## Executive result

This phase refreshes the earlier repository-only and historical audit evidence with a targeted read-only inspection of the current production catalog.

The actual show relationship is now established:

- `public.podcasts.id` is a non-null UUID primary key.
- The underlying `public.podcast_episodes.podcast_id` is a non-null UUID foreign key to `public.podcasts(id)`.
- `public.podcast_episodes.id` is a UUID primary key.
- `public.podcast_public_episodes` is a view over published `podcast_episodes`, not the base table.
- Existing v5 playlist items point to `podcast_episodes(id)`, so they are episode playlists and must not be reused for show collections.

The dedicated Listener Studio collection-sync tables and matching RPC are absent from the inspected `public` and `private` schemas. The existing playlist tables also have excess `anon` table privileges despite their RLS policies exposing only public SELECT to anonymous users. No privileges or policies were changed.

## 1. Project identity and inspection method

The Supabase project details tool confirmed:

| Field | Observed value |
|---|---|
| Project name | `crowrulesentertainment` |
| Project ref | `cevylpnoexugwgygvtgu` |
| Region | `us-west-2` |
| Status | `ACTIVE_HEALTHY` |
| PostgreSQL | `17.11.0.011` |

The broad table-list endpoint timed out. To avoid repeating a broad scan, the inspection used narrow SELECT-only queries against PostgreSQL catalogs and information-schema views for exact target relations, columns, constraints, policies, grants, and matching function names.

No row-level application data, collection contents, user identifiers, tokens, or secrets were selected.

## 2. Verified production catalog relationship

| Object | Live evidence | Conclusion |
|---|---|---|
| `public.podcasts` | `id uuid NOT NULL`; primary key `podcasts_pkey` | Canonical show catalog key is UUID |
| `public.podcast_episodes` | `id uuid NOT NULL`; primary key `podcast_episodes_pkey` | Canonical episode key is UUID |
| `public.podcast_episodes.podcast_id` | `uuid NOT NULL`; FK to `podcasts(id)` with ON DELETE CASCADE | Confirmed episode-to-show relationship |
| `public.podcast_public_episodes` | View definition selects from `podcast_episodes` and filters `status = 'published'` | Public episode projection; not a base table |
| `public.cr_podcast_playlists_v5` | `id uuid`, `user_id uuid`, name/description/public flag | Existing episode-playlist parent |
| `public.cr_podcast_playlist_items_v5` | `playlist_id uuid`, `episode_id uuid`, `position integer` | Existing episode-playlist child |
| `public.community_collections` | `id uuid`, `user_id uuid`, name/description/sort order | Separate bookmark/discovery collection |

The v5 playlist child has foreign keys to `cr_podcast_playlists_v5(id)` and `podcast_episodes(id)`. It does **not** represent a collection of shows.

### Schema design implication

A future show-collection child should reference the verified `podcasts(id)` UUID key, not an episode ID or the `podcast_public_episodes` view. This verifies the catalog key and base-table relationship only; it does not authorize a migration or settle all collection model details.

## 3. Dedicated sync objects and RPC

The targeted catalog query searched `public` and `private` for:

- `cr_listener_collections`
- `cr_listener_collection_shows`
- `cr_listener_collection_operations`

None was present in the returned relation inventory.

The matching function-name scan found playlist collaboration/notification functions, but no Listener Studio collection-sync RPC. The repository inventory also shows only one committed migration file, the editorial notification outbox migration; the collection-sync SQL files remain disposable test fixtures or design sketches.

**Conclusion:** there is no live production collection-sync schema, operation ledger, or transactional collection-sync RPC established by this inspection. The Phase 3.97/3.98 synthetic PostgreSQL fixtures remain test contracts only.

## 4. Existing RLS and grants

### RLS policy observations

RLS is enabled on all three inspected existing collection/playlist tables.

- `cr_podcast_playlists_v5`: authenticated owner policy for all commands; separate anonymous/authenticated public-read policy for public playlists other than the current user's own.
- `cr_podcast_playlist_items_v5`: authenticated owner policy checks ownership through the parent playlist; separate anonymous/authenticated read policy for public playlist items other than the current user's own.
- `community_collections`: authenticated owner-scoped SELECT, INSERT, UPDATE, and DELETE policies.

The inspected UPDATE policies on `community_collections` and the v5 playlist parent/child owner policies include ownership checks in both USING and WITH CHECK where applicable. RLS is enabled but not FORCE-enabled on these relations.

### Excess anonymous table privileges

The current ACL inventory reports `anon` privileges on both v5 episode-playlist tables beyond the intended public-read path, including INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, and TRUNCATE. The current RLS policies do not include anonymous write policies; they provide only public SELECT for anonymous users.

This is a least-privilege discrepancy, not evidence that anonymous writes currently bypass RLS. It should be reviewed as a separate, narrowly scoped cleanup. Do not bundle a grant change into the collection-sync rollout, and do not change the ACLs without explicit approval.

`community_collections` grants inspected here are owner-oriented: authenticated has SELECT/INSERT/UPDATE/DELETE; no `anon` grant appeared in the result.

## 5. Repository contract reconciliation

The live evidence now resolves the key that earlier repository-only phases intentionally left open:

| Contract item | Result |
|---|---|
| Show catalog key | **Verified:** `public.podcasts.id uuid` |
| Episode-to-show FK | **Verified:** `podcast_episodes.podcast_id -> podcasts.id` |
| Episode playlist model | **Verified:** v5 child references `podcast_episodes.id` |
| Dedicated show-collection tables | **Absent** in inspected public/private schemas |
| Dedicated sync operation ledger | **Absent** |
| Production collection-sync RPC | **Not found** by targeted function scan |
| Current RLS for existing playlist/bookmark tables | **Inspected**; policies described above |
| Excess `anon` DML grants on v5 playlists | **Confirmed**; separate least-privilege review required |
| Data API exposed-schema setting | **Not verified** by database catalog query; requires Dashboard/Management API inspection |
| Production queue integration | **Absent** from production Listener Studio per Phase 3.107/3.113 source audit |

The existing prototype bridge/runtime is not a production repository. It still requires a real, user-scoped RPC transport, request/response contract, idempotency behavior, revision semantics, and verified grants/RLS before it can be safely integrated.

## 6. Remaining blockers

1. Verify the Data API exposed-schema setting and the intended RPC exposure path in the Supabase Dashboard/Management API.
2. Design the dedicated collection and operation-ledger schema against the now-confirmed show key; review unique constraints, ownership, tombstones, revision handling, and retention.
3. Design and review a real `SECURITY INVOKER` transactional RPC with least-privilege grants and RLS defense in depth.
4. Build a deployable migration and repository adapter only after the schema/transport review; first rehearse against disposable PostgreSQL.
5. Separately review the unnecessary `anon` DML grants on the two v5 playlist tables. No cleanup is performed here.
6. Implement and test the actual authenticated user-scoped endpoint/RPC path with synthetic staging users only after staging eligibility and explicit approval.
7. Complete browser integration, account isolation, idempotency, concurrency, recovery, accessibility, privacy, and rollback gates.

## 7. Explicit non-actions

- No SQL writes, DDL, migrations, grants, RLS policies, functions, or Data API settings were changed.
- No production records or user data were read.
- No staging project, branch, paid resource, Edge Function, or secret was created or changed.
- No production Listener Studio code or feature flag was changed.
- No sync feature was activated.

## 8. Phase decision

**Live catalog key and episode relationship: VERIFIED.**  
**Dedicated collection-sync objects/RPC: NOT PRESENT in inspected schemas/function scan.**  
**Existing RLS/grants: INSPECTED; excess anonymous v5 playlist privileges require separate review.**  
**Data API exposed-schema setting: OPEN.**  
**Production integration and activation: NO-GO.**

The next safe phase is a reviewed, synthetic-only deployable schema/RPC candidate using the verified UUID show key, with all live changes still blocked behind explicit approval.
