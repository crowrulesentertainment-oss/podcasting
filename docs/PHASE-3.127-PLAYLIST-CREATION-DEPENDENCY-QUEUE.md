# Phase 3.127 — Browser Playlist Creation Dependency Queue

## Delivered

Adds `prototypes/playlist-create-dependency-queue.js`, a dependency coordinator with injected persistence and adapters. It is deliberately not yet connected to production Listener Studio or the generic IndexedDB queue.

- Creation intent is persisted under one authenticated owner before any network call.
- Dependent episode operations are persisted in a blocked state while creation is pending.
- Creation retries reuse the exact operation ID and payload, including after a retryable/ambiguous response.
- Only a matching acknowledgement containing a server-generated playlist UUID releases dependent operations.
- Permanent creation failure holds dependent work until an explicit retry action.
- Every public method checks the authenticated owner; account mismatch cannot restore, enqueue, or send another account's work.
- The queue persists each dependent enqueue acknowledgement boundary to reduce duplicate release risk.

## Important adapter contract

The injected `createPlaylist` adapter must return `{status:"acknowledged", operationId, playlistId}` only after server acknowledgement. Retryable errors must return `{status:"retryable"}`; permanent validation/authorization failures must return `{status:"permanent", code}`. The dependent enqueue callback must itself be idempotent by dependent operation ID. If the browser crashes after callback acceptance but before local persistence of `enqueued`, replay is possible; the downstream persistent sync queue's operation-ID deduplication is therefore required.

## Verification

Deno tests exercise acknowledgement binding, retry identity, permanent-failure quarantine, reload restoration, and account isolation. This is synthetic client behavior with an injected in-memory test store and fake adapters. Actual browser IndexedDB/reload and cross-tab validation remains a manual test. No production Supabase schema/RPC, production Listener Studio, hosted resources, or activation was changed.
