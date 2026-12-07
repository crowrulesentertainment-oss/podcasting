# Phase 3.75 — Staging Implementation Preflight and Go/No-Go

**Status:** Repository mapping complete; staging implementation is **NO-GO**  
**Branch:** `main`  
**Production project:** identified in the connected Supabase account, but not queried  
**Staging project:** none visible in the connected Supabase project inventory  
**Live database inspection:** not performed  
**Production changes:** none

## Executive decision

The repository provides a clear code-level show-catalog mapping: the application reads show records from `public.podcasts` using `id`, and public episode records from `podcast_public_episodes` using `podcast_id`. Listener Studio's existing v5 playlist tables store episodes, while its custom show collections remain browser-local. This supports the product-domain distinction but does **not** prove the actual database primary-key constraints or authorize a foreign key.

The connected Supabase account's project listing returned only the known production project (`cevylpnoexugwgygvtgu`, `crowrulesentertainment`, ACTIVE_HEALTHY, PostgreSQL 17.11). No separate staging project was listed. The production project was deliberately not queried for schema/catalog data and must not be used as a substitute for staging.

**Decision: NO-GO for staging schema, grants, RLS, RPC, Edge Function, or feature implementation.** Continue with disposable fixtures and repository-only preparation until a dedicated staging project is explicitly selected and approved.

## Repository evidence — code-level mapping

| Concern | Current source evidence | What it establishes | What it does not establish |
|---|---|---|---|
| Canonical show records | `assets/js/discover.js`, `assets/js/podcast-detail.js`, `assets/js/home-catalog.js` query `podcasts` and project `id` | Application-level show identity is `podcasts.id` | Actual PK constraint, SQL type, FK eligibility, or staging schema parity |
| Episode-to-show relationship | Public episode queries use `podcast_public_episodes.podcast_id`; show detail filters that field by the selected show ID | Application-level episode parent field is `podcast_id` | Whether the view's underlying source table FK references `podcasts.id`, or its constraint name/type |
| Episode playlists | `assets/js/listener-studio.js` reads `cr_podcast_playlists_v5`; child writes use `cr_podcast_playlist_items_v5` with `episode_id` | Existing playlist model is episode-based | Suitability for a show-based collection model (it is not suitable) |
| Custom show collections | `assets/js/listener-studio.js` uses account-scoped browser key `cr-listener-custom-collections-v1:<user.id>` | Existing custom collection state is browser-local and show-oriented | Any server-side table, sync API, or cross-device persistence |
| Auth client | `assets/js/supabase-client.js` initializes pinned `@supabase/supabase-js@2.120.0` with publishable key, persistent sessions, auto-refresh, URL detection, and PKCE | Current browser Auth/client initialization contract | Edge Function runtime, deployed Auth settings, signing keys, or server-side secrets |
| Tracked migration surface | Repository inventory found one tracked Supabase migration: `20261207000100_podcast_editorial_notification_outbox.sql` | No committed listener collection sync migration exists in the inspected inventory | The live project's complete schema or migration history |

The existing playlist and discovery bookmark features must remain separate from custom show collections. Do not silently migrate or reinterpret existing user data.

## Supabase project inventory

Read-only project listing through the connected Supabase account returned one project:

- Project ref: `cevylpnoexugwgygvtgu`
- Name: `crowrulesentertainment`
- Region: `us-west-2`
- Status: `ACTIVE_HEALTHY`
- PostgreSQL: `17.11.0.011`

This is the known production project. Its database was not queried in this phase. No staging project appeared in the connected account's returned project list. This is an account-scoped inventory result, not proof that no staging project exists under a different Supabase account or organization.

## Current Supabase platform requirements

Supabase's current API security guidance distinguishes schema exposure, PostgreSQL grants, and RLS as separate controls. The Data API can only reach objects for which roles have privileges; RLS then governs row access. Exposed tables/views require RLS, while function access is controlled by EXECUTE privileges. [Supabase: Securing your API](https://supabase.com/docs/guides/api/securing-your-api).

The Data API auto-exposure change was applied to existing projects on October 30, 2026: new public tables/functions are no longer automatically exposed in the same way, and grants must be verified explicitly. Existing grants remain as configured. [Supabase breaking-change notice](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).

The staging review must capture Dashboard exposed schemas and automatic exposure settings, then inspect grants and RLS independently. Do not assume a table in `private` is reachable through PostgREST, and do not expose private data tables to make an invoker RPC work. Any exact schema usage, table privileges, function EXECUTE privileges, and RPC API schema require a dedicated staging proof.

## Blocking items

| Gate | Status | Required evidence before implementation |
|---|---|---|
| Dedicated staging project | **BLOCKED** | User identifies/approves an isolated staging project; confirm its ref and environment |
| Catalog primary key and type | **BLOCKED** | Phase 3.73 read-only SQL against staging proves `podcasts.id` PK/type |
| Episode/catalog FK | **BLOCKED** | Staging catalog constraints prove the actual source table FK to the canonical show key |
| Existing grants and default ACLs | **BLOCKED** | Capture table, schema, routine, PUBLIC, inherited-role, and default privileges |
| Data API configuration | **BLOCKED** | Dashboard evidence for Data API enabled state, exposed schemas, and automatic exposure |
| Existing RLS behavior | **BLOCKED** | Current staging policies, owners, RLS flags, and adversarial two-user tests |
| Auth/server runtime | **BLOCKED** | Approved staging Auth verification and Edge Function runtime test |
| Shared rate limiting | **BLOCKED** | Approved shared store and multi-instance/outage behavior |
| Transactional RPC | **NOT IMPLEMENTED** | Reviewed migration/RPC design after all preceding evidence |
| Rollback/restore | **NOT TESTED ON STAGING** | Staging backup, rollback, and restore rehearsal |

Historical Phase 3.58 observations about production grants or policies are not current evidence and must not be treated as staging facts.

## Required sequence after staging is approved

1. Confirm the exact staging project ref and verify that it is isolated from production.
2. Execute the Phase 3.73 SELECT-only query pack against staging using read-only access; record results and errors without remediation.
3. Reconcile actual catalog constraints with repository usage. Confirm the exact show primary key, SQL type, and real FK target.
4. Review exposed schemas, schema/table/function grants, PUBLIC privileges, default ACLs, RLS policies, table ownership, and dependencies.
5. Finalize a migration design with a private data schema, owner-scoped RLS, and a narrowly exposed SECURITY INVOKER RPC only if the verified role privileges support that design.
6. Run migration, adversarial two-user tests, concurrency/idempotency tests, and rollback/restore on disposable PostgreSQL and approved staging.
7. Implement and deploy the Edge Function only after runtime/Auth/rate-limit decisions are approved.
8. Keep the browser feature disabled until the staging gates pass. Production requires a separate explicit approval.

## Explicit non-actions

This phase did not:
- execute SQL against production or staging;
- create or apply a migration;
- change grants, RLS, exposed schemas, Auth settings, or Data API configuration;
- create a Supabase project or hosted branch;
- deploy an Edge Function or configure secrets;
- change browser code or activate collection sync;
- modify the protected root `index.html`.

## Phase conclusion

**Repository-level implementation preflight: COMPLETE. Staging implementation: NO-GO.**

The code-level catalog mapping narrows the next investigation, but only actual staging constraints can authorize the foreign key and deployable schema. The immediate blocker is the absence of a separately identified and approved staging project in the connected account's project inventory.
