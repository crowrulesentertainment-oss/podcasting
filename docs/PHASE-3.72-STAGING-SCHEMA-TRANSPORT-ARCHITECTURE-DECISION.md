# Phase 3.72 — Staging Schema and Transport Architecture Decision

**Status:** Accepted as a conditional design decision; implementation remains blocked pending approved staging evidence  
**Branch:** `main`  
**Scope:** architecture decision record and review gates only  
**Live Supabase access:** none  
**Production changes:** none

## Decision summary

For the future listener show-collection sync feature, use a narrowly scoped Supabase Edge Function as the authenticated HTTP boundary and a single PostgreSQL RPC as the atomic mutation boundary. The Edge Function verifies the incoming Supabase access token with the Supabase Auth SDK, derives the user identity only from verified claims, applies request limits, and creates a fresh user-scoped Supabase client that forwards the verified bearer token. The RPC performs one complete collection operation transactionally.

The current preferred SQL posture is a `SECURITY INVOKER` RPC with tables in a non-exposed `private` schema, explicit least-privilege grants to the authenticated role, and owner-scoped RLS. The RPC alone is exposed through the configured Data API schema. This is a design preference, not a deployable grant script: it is conditional on proving that the actual role privileges, function execution context, RLS policies, schema usage, and Data API exposure behave as expected in an approved staging project.

Do not switch to `SECURITY DEFINER` merely to make a permission error disappear. If an invoker design cannot meet the required encapsulation, stop and prepare a separate security review of a tightly constrained definer function (fixed search_path, trusted owner, no dynamic SQL, explicit `auth.uid()` ownership checks, narrow EXECUTE grants, and adversarial tests). No such alternative is approved by this ADR.

## Context and evidence

The Phase 3.71 source inventory found:
- No deployable collection-sync migration or real Supabase RPC.
- A Phase 3.59 schema sketch and Phase 3.60 disposable PostgreSQL fixture only.
- An injected Auth verifier and injected request-scoped repository adapter, not a live Edge Function.
- A show-catalog foreign key that has not yet been verified.
- Existing episode playlists and community bookmark collections that are separate features and must not be repurposed.

The earlier Phase 3.58 live audit reported historical grant and Data API observations. Those are not current evidence and must be rechecked before any staging migration is designed. The Phase 3.71 inventory did not connect to Supabase.

## Chosen request path

1. Browser sends a collection operation to the Edge Function with its current Supabase access token. The browser never sends an authoritative owner ID.
2. Edge Function rejects missing/malformed bearer tokens, oversized bodies, unsupported methods/origins, and invalid request shapes before database work.
3. Supabase Auth SDK verifies the token. The function accepts only a non-anonymous authenticated subject with a valid UUID identity and expected project issuer/audience.
4. Rate limiting is keyed by the verified subject and uses a shared store suitable for multiple Edge Function instances. Limiter failure is fail-closed for mutations.
5. The function creates a fresh Supabase client per request using only the project URL, publishable key, and verified user's bearer token. No service-role or secret key is used for listener collection reads or writes.
6. The function invokes one reviewed RPC. The RPC obtains ownership from `auth.uid()`, not caller-supplied fields, and commits the mutation, revision update, idempotency record, and any tombstone as one transaction.
7. The response exposes only the documented operation result. Raw database errors, tokens, private payloads, and internal identifiers are not returned or logged.

## Data model boundary

The intended logical objects remain:
- `private.cr_listener_collections`
- `private.cr_listener_collection_shows`
- `private.cr_listener_collection_operations`

These names remain provisional until catalog, naming, and dependency checks pass. Do not write a deployable migration until the real podcast show primary key and relationship are verified. Do not point the child foreign key at an episode ID or an assumed `podcasts.id` without evidence.

The existing `cr_podcast_playlists_v5` / `cr_podcast_playlist_items_v5` tables model episode playlists. `community_collections` is a separate bookmark/discovery feature. Neither is the storage model for listener show collections.

## Required database contract

- Private tables are not added to the Data API exposed-schema list.
- Only the narrowly scoped RPC is exposed in the approved API schema.
- RPC execution is limited to the authenticated role; anonymous execution is denied.
- The invoker function uses a fixed, reviewed search path and fully qualified object references.
- Authenticated table/schema privileges are the minimum needed for invoker execution; RLS is enabled and forced where supported/appropriate after owner and migration behavior are verified.
- RLS policies enforce `auth.uid()` ownership on parent, child, and operation-ledger rows. Cross-user reads and writes must fail even when IDs are guessed.
- Browser and endpoint payloads cannot set or override owner identity.
- Operation idempotency is scoped to the authenticated owner and operation key. A repeated identical request returns the original outcome; key reuse with a different payload is rejected.
- Revision checks, membership mutation, tombstone writes, and operation-ledger insertion are atomic.
- No direct browser table-write path is introduced for these objects.

The above is a target contract. Exact grants, RLS SQL, RPC signature, and function body require a separate implementation review after staging catalog evidence exists.

## Rejected alternatives

| Alternative | Decision |
|---|---|
| Browser writes directly to collection tables | Rejected: expands the client write surface and splits atomicity across requests. |
| Service-role database client in the Edge Function | Rejected: bypasses user RLS and creates unnecessary privileged access to listener data. |
| Reuse episode playlist tables | Rejected: wrong domain model and would risk changing existing playlist behavior. |
| Reuse `community_collections` | Rejected: separate bookmark/discovery semantics. |
| Multiple independent RPCs per operation | Rejected: revision, idempotency, mutation, and tombstone state must commit atomically. |
| Deploy schema now based on the sketch | Rejected: catalog foreign key, live grants, RLS, and API exposure are unverified. |
| SECURITY DEFINER as a convenience | Rejected by default: requires a separate explicit security design and approval. |

## Blocking evidence before staging implementation

A separately authorized read-only staging inspection must establish:
1. Exact staging project identity and isolation from production.
2. Actual show catalog primary key, data type, and relationship constraints.
3. Existing collection/bookmark/playlist objects, policies, grants, indexes, and dependent views/functions.
4. Data API exposed schemas and function exposure behavior.
5. Effective schema/table/function privileges for `anon`, `authenticated`, and service roles.
6. RLS policy behavior and ownership column compatibility.
7. Edge Function runtime/auth SDK versions and supported signing-key verification behavior.
8. A staging-compatible shared rate-limit store and failure policy.
9. Backup/restore and rollback expectations for the new collection data.

If no dedicated staging project exists, do not create a paid project or hosted branch as an assumed next step. Continue with disposable PostgreSQL fixtures and documentation until the user explicitly approves a suitable staging environment.

## Implementation acceptance gates

- [ ] Read-only staging inventory reviewed and timestamped.
- [ ] Catalog FK and data type proven from live staging metadata.
- [ ] Migration reviewed for idempotent application, dependency order, and safe rollback.
- [ ] Exposed-schema and RPC-only API surface verified.
- [ ] Grants and RLS reviewed independently; anonymous access denied.
- [ ] Two-user adversarial RLS tests pass against real staging.
- [ ] Auth token verification and signing-key rotation tested against staging Auth.
- [ ] User-scoped Edge Function client contains no service-role credential.
- [ ] Atomicity, retries, idempotency mismatch, stale revision, tombstone, concurrency, and rollback tests pass.
- [ ] Shared rate limiter tested across multiple instances and outage conditions.
- [ ] Logs redact tokens, private collection data, and raw SQL errors.
- [ ] Staging deployment and rollback explicitly approved.

## Consequences

This architecture preserves the existing browser Auth/RLS model and isolates collection mutations behind a small server-side boundary. It keeps the client prototype reusable while making the missing live integration work explicit. It also means staging implementation is not yet authorized or ready: the next safe activity is to prepare the exact read-only inspection query pack and evidence template, not to write or apply a production migration.

## Phase conclusion

**Architecture direction selected; implementation remains NO-GO.** This ADR changes no database object, grant, policy, Data API setting, secret, Edge Function, or deployment. Staging and production activation each require separate explicit approval.
