# Phase 3.71 — Read-Only Supabase Integration Inventory

**Branch:** `main`  
**Scope:** repository-source inventory and reconciliation with the prior Phase 3.58 audit  
**Live access:** none performed in this phase  
**Change type:** documentation only; no SQL, schema, grants, RLS, Data API, secrets, or deployments changed

## Executive result

The repository contains one committed Supabase migration, two SQL draft files, a staging-only collection-sync schema sketch, and a disposable PostgreSQL implementation used by CI. It does not contain a deployable collection-sync migration, a real Supabase Auth-to-database endpoint adapter, or a live collection-sync RPC.

The earlier Phase 3.58 document records a read-only live-project catalog/advisor inspection. Its observations are historical evidence from that audit, not a fresh measurement in Phase 3.71. No live Supabase connection or query was performed now, so current production state must be revalidated before any staging design is finalized.

## 1. Repository object inventory

| Area | Repository evidence | Interpretation |
|---|---|---|
| Supabase migrations | `supabase/migrations/20261207000100_podcast_editorial_notification_outbox.sql` | One committed migration file is present in the repository inventory. Its header says review-only/not applied to production. |
| SQL drafts | `supabase/drafts/20261203_episode_drafts.preflight.sql`, `20261203_episode_drafts.regression.sql` | Draft-related preflight/regression scripts; preflight explicitly says read-only and isolated-test-only. |
| Sync schema sketch | `supabase/tests/phase-3.59-staging-sync-schema-design.sql` | Design sketch only; explicitly not executable migration SQL. |
| Disposable sync SQL | `supabase/tests/phase-3.60-disposable-collection-sync-migration.sql` | Creates isolated `phase360` objects inside a transaction and rolls back; CI fixture, not a hosted Supabase migration. |
| Auth verification | `prototypes/supabase-auth-verifier.js` | Injected Supabase Auth SDK seam; not wired to a deployed function or real staging project in this phase. |
| Supabase repository adapter | `prototypes/supabase-collection-sync-repository.js` | Injected request-scoped client factory and operation callback; does not implement a real PostgREST/RPC operation. |
| Endpoint composition | `prototypes/supabase-collection-sync-endpoint.js` and related endpoint prototypes | Prototype composition and tests; not a deployed Edge Function. |
| Browser Supabase client | `assets/js/supabase-client.js` | Shared browser client initialized with publishable key and persistent PKCE session. This is not a suitable server-side user-scoped sync adapter. |

The recursive repository tree contained 198 tracked files at inspection time. The migration and draft counts above refer to tracked paths in that tree, not to objects currently deployed in Supabase.

## 2. Collection model and proposed objects

The Phase 3.59 blueprint deliberately keeps show-based listener collections separate from existing product features:

- `cr_podcast_playlists_v5` / `cr_podcast_playlist_items_v5`: episode playlists, not show collections.
- `community_collections`: discovery/bookmark collections, not the Listener Studio show-collection model.
- Proposed future sync objects: `private.cr_listener_collections`, `private.cr_listener_collection_shows`, and `private.cr_listener_collection_operations`.
- Proposed public transport: one narrowly scoped `SECURITY INVOKER` RPC; private tables remain outside the Data API exposed-schema list.

The proposed child foreign key to the podcast catalog is intentionally unresolved. The blueprint requires catalog verification before a deployable migration is written. Do not guess the show primary key or reuse the episode playlist foreign key.

## 3. Security and authorization inventory

### Sync-specific source status

- The API contract prohibits caller-supplied `ownerId`, `userId`, or `user_id` as authority.
- The prototype verifier delegates token validation to an injected Supabase Auth SDK call and returns a verified subject.
- The prototype repository expects a request-scoped user client factory and an injected operation callback.
- The disposable Phase 3.60 SQL models owner-scoped RLS, parent-child ownership, transaction-scoped idempotency locking, revision checks, tombstones, and rollback.
- These pieces do not prove live grants, live RLS, real Auth verification, or an actual RPC transaction.

### Existing committed migration — editorial notification outbox

The single tracked migration creates `public.podcast_editorial_notification_outbox`, enables RLS, revokes table privileges from `anon` and `authenticated`, and grants service-role access. It also creates a trigger function marked `SECURITY DEFINER` with `search_path = public, pg_temp`, and revokes function execution from `PUBLIC`, `anon`, and `authenticated`.

This is an editorial-notification feature, not collection sync. Its presence in source does not prove it has been applied to any environment. Its SECURITY DEFINER posture should be reviewed in the context of that feature; it must not be copied as a default pattern for listener collection RPCs.

### Browser client boundary

The browser client uses the publishable key and persists the user's PKCE session. It is a browser session client, not a server-side endpoint client. A future server adapter must be separate, request-scoped, forward only a verified bearer token, and never use service-role credentials for listener data operations.

## 4. Historical live-project findings — not refreshed in Phase 3.71

Phase 3.58 records the following from its earlier read-only live catalog/advisor inspection:

- No dedicated `cr_listener_collections`, `cr_listener_collection_shows`, or `cr_listener_collection_operations` tables were found at that time.
- Existing v5 episode-playlist tables had unnecessary `anon` DML grants, while inspected RLS policies had no anonymous write policies. The audit recommended a separately reviewed least-privilege cleanup, preserving intended public reads.
- The current Data API exposed-schema setting could not be established from that audit's database session.
- Advisor findings included broader-project SECURITY DEFINER/RLS warnings; the audit explicitly treated them as targeted review items, not proof of a sync-specific vulnerability.

These findings are historical and must not be represented as today's live state. Recheck the relevant catalog, grants, RLS policies, function definitions, Advisor results, and Data API settings through an approved read-only live inspection before acting on them.

## 5. Staging readiness gap matrix

| Requirement | Repository evidence | Current conclusion |
|---|---|---|
| Dedicated sync schema migration | Design sketch + disposable fixture only | Not implemented for Supabase |
| Actual catalog show key / FK | Blueprint says verify first | Open |
| Actual Supabase Auth verifier wiring | Injected verifier prototype | Not connected |
| Actual request-scoped Supabase data client | Injected factory seam | Not connected |
| Actual RPC / transaction function | Disposable SQL only | Not implemented |
| Live RLS and grants verification | Historical Phase 3.58 report only | Refresh required |
| Data API exposed-schema setting | Historical report says unknown | Open |
| Real two-user staging validation | No evidence in current repo artifacts | Not run |
| Shared distributed limiter | Prototype/disposable tests | Real staging implementation not connected |
| Production deployment | No deployment in this phase | Not approved |

## 6. Read-only inspection checklist for a separately approved staging project

When a staging project and read-only credentials are explicitly authorized, collect evidence without applying changes:

1. Project identity and environment confirmation; never infer staging from a project name alone.
2. `pg_tables` / `pg_class` inventory for the relevant collection, playlist, bookmark, and notification objects.
3. `pg_policies` rows for each relevant table, including command, role, `USING`, and `WITH CHECK`.
4. `information_schema.role_table_grants`, schema usage, sequence grants, and function EXECUTE privileges for `anon`, `authenticated`, `service_role`, and `PUBLIC`.
5. `pg_proc` function definitions, owner, `prosecdef`, volatility, configuration/search_path, and effective execute privileges for relevant RPCs/triggers.
6. Foreign keys and primary keys for the podcast show catalog and current listener collection-related tables.
7. Data API exposed-schema settings from the Dashboard/Management API; database catalog access alone is not a substitute.
8. Supabase Advisors filtered to relevant objects, preserving the distinction between warnings and confirmed vulnerabilities.
9. Record timestamp, project ref, query text, and sanitized results. Do not export secrets, user data, or full private payloads.

The inspection must be read-only. Do not run migration, grant, policy, function, Data API, or secret changes as part of inventory.

## 7. Phase decision

**Repository inventory: complete. Live staging inventory: not performed.**

The codebase supports a clear next decision path, but does not yet establish that a staging implementation can safely be applied. The next step should be an explicitly authorized read-only inspection of a dedicated staging project, followed by a schema/transport decision and a deployable migration review. Production remains untouched and separate approval is required for every production change or activation.
