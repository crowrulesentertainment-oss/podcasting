# Phase 3.58 — Production Cross-Device Sync Readiness Audit

**Audit date:** 2026-12-07  
**Decision:** **NO-GO for production sync implementation or activation**  
**Scope:** Read-only review of the live CrowRules Supabase project and the isolated sync prototypes/tests. No production objects or settings were changed.

## Executive result

The architecture and disposable PostgreSQL tests establish a useful design baseline, but the feature is not production-ready. The live project has no dedicated show-collection sync tables, and the endpoint/repository adapters remain prototypes. Several deployment and security controls still require decisions and verification.

The audit deliberately separates findings about the existing platform from defects in the proposed sync design. Existing project-wide Supabase advisor findings are not automatically evidence of a sync-specific exploit; they require targeted review before a broad rollout.

## Live Supabase observations

Read-only catalog queries were run against project `cevylpnoexugwgygvtgu`.

### Collection data model

- No live tables named `cr_listener_collections`, `cr_listener_collection_shows`, or `cr_listener_collection_operations` were found in the database catalog.
- `cr_podcast_playlists_v5` stores episode playlists: its child table references `episode_id`, and the parent has `user_id`, name, description, and public visibility.
- `community_collections` is a separate bookmark-collection feature with `user_id`, name, description, and sort order. It is not the Listener Studio show-collection model.
- The existing RLS policies on these tables are enabled and owner/public-read scoped as intended for their current purposes. They should not be repurposed for the new show-based collection contract.

### Existing grants requiring cleanup review

The live ACLs for `cr_podcast_playlists_v5` and `cr_podcast_playlist_items_v5` include `anon` table-level SELECT, INSERT, UPDATE, and DELETE privileges. The inspected RLS policies give anonymous users public SELECT policies, but no anonymous write policies; RLS therefore remains the row-level enforcement layer. The extra anonymous write grants are unnecessary and violate least-privilege expectations.

Before sync rollout, review and remove only the unnecessary anonymous DML privileges while preserving any intentional anonymous public-read behavior. This is a proposed future change, not an action taken in this audit.

By contrast, `community_collections` has no anonymous table privileges and has authenticated owner-scoped policies.

### Supabase Advisor snapshot

The read-only advisor snapshot reported:

- **Security:** 91 informational RLS-enabled/no-policy findings across the wider project; 9 SECURITY DEFINER view findings; 37 warnings for SECURITY DEFINER functions executable by `anon`; and 72 warnings for SECURITY DEFINER functions executable by `authenticated`.
- Two named podcast-related SECURITY DEFINER views were `public.podcast_public_member_profiles` and `public.podcast_rankings_period_live`.
- The function warnings include podcast-related RPCs. A warning is a review requirement, not proof that every function is exploitable; inspect each function body, purpose, grants, search path, and data returned before deciding remediation.
- **Performance:** 7 duplicate-index warnings across other project tables; none of the listed duplicates were on the two v5 playlist tables. Auth connection allocation also had an informational recommendation.
- **Health:** no findings were returned in this snapshot.

This is a large multi-product Supabase project. These aggregate advisor counts should not be treated as a completed audit of every object. The full `list_tables` inventory request timed out, so this phase used focused catalog queries for the relevant collection tables, policies, grants, and views.

### Data API exposure

Supabase enforced the change that stops automatically exposing new public-schema tables to the Data and GraphQL APIs on 2026-10-30. The current Data API exposed-schema setting could not be established from the read-only database session. Do not assume a new table or RPC will be reachable, or assume that a private schema is exposed. Before implementation, explicitly inspect the project's Data API settings and choose a matching schema/transport/grant design.

## Prototype and test review

### What is demonstrated

- The endpoint prototype rejects missing/invalid bearer sessions through an injected verifier, derives the principal from the verifier result rather than request JSON, validates the request contract, hides foreign-object existence, and maps conflicts/retryable outcomes to safe responses.
- The repository prototype models owner isolation, revisions, tombstones, idempotency, and rollback behavior in memory.
- Phase 3.56 uses a disposable PostgreSQL 17 fixture to test transactional mutation, RLS, rollback, and idempotency.
- Phase 3.57 opens independent PostgreSQL sessions and passed duplicate-operation and competing-revision race tests.

### What is not yet proven

- The endpoint's token verifier is injected. No production Supabase Auth verification adapter has been connected.
- The endpoint's operation adapter is injected. No real user-scoped Supabase client or production transaction function is connected.
- The endpoint prototype does not yet implement an explicit CORS/OPTIONS policy, request-body byte limit before JSON parsing, or rate limiting. Contract payload validation after `request.json()` is not a substitute for an ingress size limit.
- The in-memory repository is not a database adapter and does not provide cross-process locking.
- Phases 3.56 and 3.57 test disposable fixture SQL, not a deployed production migration or the live project's actual authorization functions.
- No two real Supabase-authenticated test accounts have yet exercised the endpoint against a staging database. The concurrency test is a targeted race test, not a production load or soak test.

## Required gates before a production implementation

1. **Schema and transport decision**
   - Select an explicit table schema and endpoint/RPC transport.
   - Inspect Data API exposed schemas in the Dashboard/Management API.
   - Document exact `USAGE`, table, sequence, and function grants required by the selected design.
   - Keep operation ledger and implementation details inaccessible to direct public/anonymous API access.

2. **Least-privilege cleanup**
   - Review the unnecessary `anon` DML grants on the two existing v5 episode-playlist tables.
   - Preserve only the intentional public-read path.
   - Review the relevant podcast SECURITY DEFINER views/functions flagged by Advisors; do not make blanket changes to unrelated platform objects.

3. **Production authorization**
   - Verify access tokens with Supabase Auth (for example, a trusted `auth.getUser(token)` call), and derive the principal only from verified identity.
   - Forward the user's JWT to a user-scoped database client so RLS is actually enforced. Do not use a service-role key as the listener data client.
   - Authorize every parent and child operation by owner; do not trust request-supplied owner IDs.
   - Use RLS as defense in depth and grant only the operations required by the chosen RPC/endpoint.
   - If a SECURITY DEFINER function is proposed, require a separate review of ownership, fixed search_path, internal auth checks, EXECUTE grants, and Supabase Advisor results. Prefer SECURITY INVOKER.

4. **Atomic persistence**
   - In one transaction: lock/claim the idempotency key, verify ownership, compare revision, mutate collection/items, increment revision, record tombstones, and persist the exact acknowledgement.
   - Enforce a unique owner/operation key and reject key reuse with a different canonical request.
   - Preserve conflict responses; do not use last-write-wins.

5. **Endpoint hardening**
   - Enforce HTTPS, POST/OPTIONS behavior, strict content type, exact CORS origin allowlist, and a body-byte limit before parsing.
   - Add per-user and per-IP rate limits, request timeouts, bounded retries, and safe structured logs without tokens or private collection payloads.
   - Keep error responses non-enumerating and avoid leaking SQL/database details.

6. **Verification and recovery**
   - Add tests against the actual migration and endpoint adapter using two separate authenticated users, including cross-account reads/writes, stale revision, duplicate replay, changed-payload replay, tombstones, and interrupted transactions.
   - Run concurrent sessions against the actual transaction implementation, plus realistic load/lock-contention checks.
   - Prove backup/export and restore behavior, deletion recovery, local queue quarantine on account switch, and rollback of the rollout.
   - Start with opt-in/canary sync, monitor conflict/error/latency rates, and retain the existing local export/import recovery path.

7. **Explicit approval**
   - Production migration, grants, RLS, Data API exposure, Edge Function deployment, secrets, real-user staging tests, and activation each require separate explicit approval.

## Go/no-go checklist

| Gate | Status |
|---|---|
| Existing collection model audited | <span>PASS — separate show collections from episode playlists/bookmarks</span> |
| Dedicated live sync tables | **NOT PRESENT — expected before implementation** |
| Current RLS on relevant existing tables | **PASS for inspected current policies** |
| Least-privilege grants | **ACTION REQUIRED — anon DML grants on v5 playlists** |
| Data API exposure decision | **OPEN** |
| Real Supabase Auth verifier | **NOT IMPLEMENTED** |
| User-scoped database adapter | **NOT IMPLEMENTED** |
| Production transaction function | **NOT IMPLEMENTED** |
| Endpoint CORS/body limit/rate limit | **NOT IMPLEMENTED** |
| Disposable PostgreSQL transaction/race tests | **PASS** |
| Two real authenticated staging users | **NOT RUN** |
| Production rollout approval | **NOT GRANTED** |

**Final decision:** Continue with a staging-only implementation plan after the schema/transport and least-privilege decisions are resolved. Do not deploy or activate cross-device collection sync yet.

## References

- [Phase 3.47 collection sync plan](PHASE-3.47-CROSS-DEVICE-COLLECTION-SYNC-PLAN.md)
- [Phase 3.52 API contract](PHASE-3.52-REMOTE-SYNC-API-CONTRACT.md)
- [Phase 3.54 endpoint prototype](../prototypes/collection-sync-endpoint.js)
- [Phase 3.56 PostgreSQL transaction test](../supabase/tests/phase-3.56-remote-sync-postgres-integration.sql)
- [Phase 3.57 multi-session test](../supabase/tests/phase-3.57-concurrent-remote-sync-integration.sh)
- [Supabase Row Level Security guide](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase securing your data guide](https://supabase.com/docs/guides/database/secure-data)
- [Supabase Data API auto-exposure breaking change](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
