# Phase 3.123 — Listener Studio Production Integration Readiness

**Decision: NO-GO for production wiring.** This phase audits the current production Listener Studio write paths against the persistent sync prototype. It adds a repeatable source-contract test and an integration boundary. It does not modify production Listener Studio behavior.

## Executive finding

The current Listener Studio playlist feature is an **episode playlist** backed by `cr_podcast_playlists_v5` and `cr_podcast_playlist_items_v5`. The prototype queue protocol is a **show collection** protocol whose operations reference show IDs and expect a dedicated collection-sync RPC. The live schema audit (Phase 3.114) found no dedicated show-collection sync tables, operation ledger, or matching RPC in the inspected schemas.

These are not interchangeable data models. Routing current episode-playlist writes through the candidate show-collection RPC would change product semantics and risk data loss or corruption. The production UI must remain on its existing direct Supabase writes until a separately designed episode-playlist sync contract exists or the product explicitly introduces a distinct show-collections feature.

## 1. Production write-path inventory

Source reviewed: `assets/js/listener-studio.js` on `main`.

| User action | Existing table | Current write | Integration decision |
|---|---|---|---|
| Save episode into a playlist | `cr_podcast_playlist_items_v5` | `upsert` keyed by playlist/episode; position derived from current max | Do not route through show-collection `item.add` |
| Reorder playlist | `cr_podcast_playlist_items_v5` | Sequential per-item `upsert` calls | Needs one atomic episode-order contract; current loop is not a transaction |
| Delete playlist | `cr_podcast_playlists_v5` | Owner-filtered `delete`; child cleanup relies on DB cascade | Requires episode-playlist delete semantics and verified cascade behavior |
| Edit playlist details/visibility | `cr_podcast_playlists_v5` | Owner-filtered `update` | Needs episode-playlist metadata contract; visibility is part of current product |
| Remove episode from playlist | `cr_podcast_playlist_items_v5` | Delete by playlist and episode | Needs episode membership removal contract |
| Create private playlist | `cr_podcast_playlists_v5` | Insert owner/name/description/private flag | Needs playlist creation contract and generated ID return |

Read paths load playlist headers and episode item rows directly. Playback consumes ordered episode IDs. The feature is not a list of podcast show IDs.

## 2. Model mismatch with the candidate sync protocol

| Concern | Current Listener Studio | Candidate collection-sync prototype |
|---|---|---|
| Parent object | Episode playlist | Show collection |
| Child identity | `episode_id` UUID | `showId` / show catalog ID |
| Parent fields | name, description, is_public, timestamps | collection ID, revision, owner |
| Membership order | position over episode rows | ordered show IDs |
| Actions | create, metadata edit, visibility, add episode, remove episode, reorder episodes, delete | item.add, item.remove, item.reorder, collection.rename, collection.delete |
| Backend | Existing v5 playlist tables | Synthetic RPC/schema contract only |
| Production endpoint | Existing direct PostgREST writes | No deployed collection RPC found in Phase 3.114 |

The existing show catalog uses `podcasts.id uuid`; playlist membership uses `podcast_episodes.id uuid`. A future episode-playlist queue must validate episode IDs against the episode base table and preserve playlist visibility semantics. It must not silently substitute show IDs.

## 3. Queue/runtime contract requirements

Before any production UI import is allowed:

1. **Define the correct domain contract.** Decide whether the queued feature is episode playlists or a separate show-collections feature. This phase assumes existing Listener Studio playlists remain episode playlists.
2. **Design a dedicated episode-playlist operation protocol.** It must represent create, metadata/visibility update, add/remove episode, atomic reorder, and delete. Define revision behavior, deleted-parent behavior, conflict snapshots, and idempotency for each.
3. **Use one atomic server operation boundary.** Reorder must not partially persist a series of independent row upserts. The server must validate the full ordered episode list and update revision/membership atomically.
4. **Verify production database contract first.** Confirm FK cascade, unique constraints, RLS, grants, function exposure, and actual RPC owner/privileges. Phase 3.114 identified excess `anon` DML table grants on the existing v5 tables; review separately and do not bundle ACL changes.
5. **Keep credentials ephemeral.** Obtain the current access token at send time from Supabase Auth. Never persist tokens in IndexedDB or logs. Use `auth.uid()`/authenticated principal authorization on the server, not user-editable metadata.
6. **Bind acknowledgements to the exact operation.** A server envelope must echo the operation ID, return a validated revision, and provide a documented outcome. Unknown/malformed responses fail closed.
7. **Persist conflict decisions before sending.** A conflict resolution must be durably saved locally before another send is possible.
8. **Preserve one write owner.** A feature flag or migration cutover must disable the old direct write path before the queue owns that same mutation. No dual writes or best-effort fallback that repeats a possibly committed request.
9. **Plan migration and rollback.** Existing rows remain canonical; no bulk rewrite or conversion to show collections without a reviewed migration, backup/restore plan, reconciliation report, and explicit approval.
10. **Expose accessible UI states.** Waiting locally, offline, online-awaiting-user, syncing, another tab syncing, conflict review, retry exhausted, recovery required, storage unavailable/quota, signed out, account mismatch, and last successful sync time.

## 4. Production UI integration map

The safe eventual architecture is:

- `listener-studio.js`: UI intent and rendering only for operations explicitly migrated to the new owner.
- Auth lifecycle: one queue per authenticated user; serialize initial session and auth events; pause/persist previous account before switching.
- IndexedDB: per-account queue only; no tokens; validated snapshots; explicit export/discard recovery.
- Runtime: check online advisory state, revalidate active session, acquire Web Lock, and require explicit user action to flush.
- Repository adapter: call a deployed, user-scoped RPC; normalize exact acknowledgements/conflicts; never assume an endpoint exists.
- Database RPC: `SECURITY INVOKER`, least-privilege grants, RLS/ownership enforcement, strict request validation, idempotency ledger, atomic membership/revision update.
- Status UI: accessible text/live region and actionable recovery controls; no raw SQL messages, tokens, or private payloads.

## 5. Required release gates

- [ ] Product decision on episode playlists versus separate show collections
- [ ] Episode-playlist RPC/schema design and security review
- [ ] Disposable PostgreSQL adversarial, concurrency, idempotency, and rollback tests
- [ ] Supabase-specific JWT, RLS, grants, exposed-schema and RPC execution tests
- [ ] Production schema/ACL read-only verification refreshed immediately before release
- [ ] Cross-browser E2E: offline, reload, two tabs, account switch, sign-out, storage quota, conflict/recovery
- [ ] Accessibility and screen-reader validation
- [ ] Migration/reconciliation/rollback plan
- [ ] Explicit approval for each production database or UI cutover

## 6. Explicit non-actions

- No edits to `assets/js/listener-studio.js`, `assets/js/app-shell.js`, HTML, CSS, or production browser bundles.
- No production Supabase SQL, DDL, migration, grants, policies, functions, RPC, settings, or data changes.
- No new production tables, Edge Functions, secrets, staging projects, or paid resources.
- No activation, feature flag, dual-write, or production endpoint request.

## Phase decision

**Runtime prototype:** useful technical foundation, not production-integrated.  
**Current Listener Studio episode playlists:** remain on existing direct Supabase writes.  
**Candidate show-collection sync RPC:** not a valid replacement for current episode-playlist writes.  
**Production integration:** NO-GO until the domain model and deployed server contract are designed and verified.
