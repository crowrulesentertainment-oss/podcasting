# Phase 3.128 — IndexedDB Persistence and Crash Recovery

## Delivered

- `prototypes/playlist-create-indexeddb.js` adds a dedicated IndexedDB database (`crowrules-playlist-dependencies`) with an owner-keyed object store. It does not alter the existing generic sync database or its schema.
- Each save is a single IndexedDB readwrite transaction; database version changes close the old connection.
- `createIndexedDbPlaylistDependencyQueue` wraps the Phase 3.127 coordinator. Every restore, creation intent, dependent enqueue, retry, and sync action obtains the same exclusive per-account Web Lock and reloads the latest persisted snapshot before mutation.
- If Web Locks are unavailable or another tab owns the lock, the operation fails closed rather than releasing work concurrently.
- Interrupted `sending` creation intents are normalized to `pending` during restore; the same operation ID and payload are reused. Acknowledged canonical playlist IDs and dependent states are persisted before returning.
- `prototypes/playlist-create-indexeddb-validation.html` is a real-browser test page for IndexedDB close/reopen recovery and two-tab Web Lock contention. It uses synthetic IDs and a fake adapter only.

## Test and validation boundaries

Deno CI checks the adapter contract, owner-keyed storage, readwrite transaction, version-change handling, and lock/reload sequence. The HTML harness is the manual browser validation path; it must be run over localhost or HTTPS. For contention, hold the lock in one tab and run the contention check in a second tab.

These tests do not prove all browser engines or mobile browser behavior. The cross-browser manual matrix remains outstanding. No hosted Supabase schema/RPC, production Listener Studio, real user data, paid resources, or production activation was changed.

## Crash and duplicate delivery guarantee

IndexedDB commits local state atomically, but it cannot make a local transaction atomic with a remote server call. If a browser closes after a dependent enqueue is accepted but before its local `enqueued` marker commits, the dependent may be offered again after recovery. The downstream queue must therefore deduplicate by the stable dependent operation ID. The same creation operation ID/payload must be used after an ambiguous timeout.