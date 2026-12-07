# Phase 3.107 — Listener Studio sync integration readiness audit

## Executive finding

**Not ready for production integration.** The persistent queue, conflict recovery, IndexedDB store, auth verifier, endpoint contract, and Supabase repository adapter are separate prototypes/contracts. The production Listener Studio page does not import or instantiate the persistent queue, and its current playlist workflows continue to call Supabase directly.

This phase records integration blockers and the order in which they must be resolved. It does not connect prototypes to production UI, change Supabase, or activate background synchronization.

## Current production Listener Studio behavior

Reviewed `assets/js/listener-studio.js`, `assets/js/app-shell.js`, and `assets/js/supabase-client.js`.

- Listener Studio loads the current user’s profile, follows, listening history, progress, and playlists using the shared browser Supabase client.
- Playlist create/update/delete and playlist-item insert/update/delete operations are issued directly from the page. Reordering currently upserts each item sequentially; it is not routed through the Phase 3.98/3.102 transactional collection-sync contracts.
- Personal saved episodes, notes, preferences, recommendation feedback, and discovery collections are browser-local storage features. They are not the persistent IndexedDB sync queue.
- The app shell listens for Supabase Auth state changes to render account controls and tracks the active listener ID for playback progress writes. It does not construct, restore, pause, persist, or dispose a queue client on auth transitions.
- No production Listener Studio module imports `collection-sync-indexeddb.js`, `collection-sync-client.js`, or the conflict-resolution prototypes.

## Blocking integration mismatches

### 1. Queue adapter call contract does not match the repository adapter

The persistent queue calls `adapter.applyOperation(operation, authenticatedUserId)`. The Supabase repository prototype exposes `applyOperation({ principalId, accessToken, request })`. A deliberate adapter/bridge is required; the repository must not be passed directly to the queue.

### 2. Acknowledgement response cannot currently retire a queue item

The in-memory queue only acknowledges an operation when the adapter response contains `{ status: "acknowledged", operationId: item.id }`. The Supabase repository adapter currently returns `{ status: "acknowledged", revision, serverTime }` without `operationId`. If wired directly through a thin bridge without normalizing this response, the queue will mark a successful server response as an unexpected failure and retain the item.

The bridge must bind the returned acknowledgement to the submitted operation ID, after verifying the server response belongs to that request. It must not invent an acknowledgement for an ambiguous or malformed response.

### 3. Auth lifecycle integration is absent

A production integration needs explicit handling for:
- initial session resolution before restore;
- `SIGNED_IN` and `TOKEN_REFRESHED` without duplicate restore races;
- `SIGNED_OUT` pause and persistence before the session is discarded where possible;
- `USER_UPDATED` and account switching;
- tab visibility, page shutdown, and interrupted in-flight requests;
- stale callbacks from a previous account after a rapid account switch.

Do not persist access or refresh tokens in IndexedDB. Obtain a current access token from the authenticated Supabase session only when a send is authorized.

### 4. Conflict resolution persistence needs a single owner

Phase 3.102 changes the in-memory queue through the exposed underlying client and then requires wrapper `persist()`. Production integration must make confirmation plus durable local persistence one guarded UI action. If persistence fails, clearly report that the resolution was not durably saved; do not silently flush it.

### 5. Existing playlist mutations must not be double-written

The current direct Supabase playlist code and a future queued collection-sync path must not both own the same mutation. Before enabling the queue, define which operations migrate to the transactional RPC contract, how legacy playlist rows map to the canonical collection model, and how old UI paths are disabled or routed. Avoid dual-write behavior.

## Required user-facing states

Before release, Listener Studio needs visible, accessible states for:
- local changes waiting to sync;
- syncing / another tab currently syncing;
- offline or temporary failure with retry;
- revision conflict requiring user review;
- deleted or inaccessible collection;
- account mismatch / sign-in required;
- local storage unavailable or quota exceeded;
- recovery snapshot available, export, and explicit discard;
- successful sync and last successful sync time.

Never expose raw access tokens, full private operation payloads, or sensitive server errors in status text, analytics, or logs.

## Recommended implementation sequence

1. **Adapter bridge contract:** define one strict queue-to-repository bridge; normalize acknowledgement IDs; preserve conflict snapshots and terminal error classifications. Add contract tests for every response shape.
2. **Auth lifecycle controller:** create one account-scoped queue only after session identity is known; serialize auth transitions; pause old owner before switching; reject stale account callbacks.
3. **Server contract verification:** reconcile the deployed collection RPC, idempotency ledger, owner authorization, revisions, and schema against repository evidence. Synthetic SQL tests are not proof of production schema or policy behavior.
4. **Playlist ownership migration plan:** map existing playlist and item data to the collection contract; specify safe backfill/compatibility and rollback; require explicit approval before any production migration.
5. **UI integration:** add sync status, conflict review, recovery export/discard, and accessible error handling without duplicating current writes.
6. **Browser validation:** automate actual Chromium/Firefox/WebKit flows where available; manually validate target Safari/iOS/Android versions and storage failure behavior.
7. **Security and release gate:** review RLS, RPC grants, token handling, idempotency, account isolation, multi-tab behavior, privacy, data retention, and rollback. Production activation remains a separate approval.

## Acceptance criteria

- No operation can be sent under an identity other than its persisted owner.
- Acknowledgements retire only the exact submitted operation ID.
- Retries preserve the same idempotency ID; semantic replacements use a fresh ID.
- Account changes cannot flush, restore, or mutate the previous account’s queue.
- Conflict resolution is durably saved before any follow-up send.
- Existing playlist writes have exactly one owner; no dual writes.
- Browser tests demonstrate reload recovery, multi-tab exclusion, account switching, and failure recovery.
- Production schema, RLS, grants, RPCs, and migration history are independently verified before any production integration.

## Verification boundary

This is a source-level readiness audit of repository files and existing prototypes. It is not a live Supabase inspection, browser E2E result, or production security certification. No production database, authentication configuration, Storage object, hosted service, or live Listener Studio behavior was changed.
