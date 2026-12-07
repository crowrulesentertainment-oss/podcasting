# Phase 3.103 — Persistent Listener Studio sync queue

**Status: browser-storage adapter and persistence wrapper implemented; production activation remains off.**

Phase 3.103 adds an account-scoped IndexedDB store and a persistent wrapper around the existing sync client.

## What is persisted

For each authenticated owner ID, the store retains:
- Pending, failed, and conflicted operations, including their idempotency IDs.
- Retry attempt counts and retry delay metadata.
- Conflict snapshots and resolved-conflict history.
- Acknowledged operation IDs.
- The paused state.

The IndexedDB object store uses the authenticated owner ID as its key. Every save checks that the snapshot owner matches the key. Restore rejects snapshots for a different owner, malformed queue items, duplicate operation IDs, and acknowledgement IDs that overlap queued work.

## Restart and interruption behavior

- A queue snapshot is saved before a flush begins.
- After a completed flush, the updated queue and acknowledgement ledger are saved.
- If a browser closes during an in-flight request, the last saved operation remains available. A restored `sending` item is normalized to `pending` and retried with the same idempotency ID.
- A conflict remains quarantined after restart; restoration does not automatically send it or later queued work.
- Account switching pauses the current account's queue. It does not reassign its operations to another owner.

## Integration surface

- `prototypes/collection-sync-indexeddb.js` exports `createIndexedDbSyncStore` and `createPersistentSyncClient`.
- `prototypes/collection-sync-client.js` now exposes validated `restore(snapshot)`.
- The persistence wrapper exposes `client`, `persist()`, `restore()`, and async enqueue/flush/resume/account-switch operations.
- Existing conflict-resolution helpers operate on the underlying client. A caller that confirms a visual conflict resolution must call the wrapper's `persist()` immediately afterward to durably save the changed queue and resolution history.

## Security and privacy limits

IndexedDB is browser-local, same-origin storage. It is not encrypted by this implementation and must not be treated as a secure vault. Any script executing with the site's origin may potentially access it. Do not persist authentication tokens, session secrets, payment details, or unnecessary personal data in queue payloads. Clear account-scoped records on an explicit user request or account-removal workflow, not merely on sign-out if pending work must be retained.

The adapter requires browser IndexedDB. It is not used by server-side code and introduces no hosted database, paid service, or production Supabase change.

## Verification boundary

`supabase/tests/phase-3.103-indexeddb-sync-persistence.test.ts` uses a deterministic in-memory store contract to verify restoration, per-owner isolation, interrupted-request recovery, conflict quarantine, malformed snapshots, and persistence-before-flush behavior. It does not exercise a real browser's IndexedDB implementation or prove the full production UI integration.
