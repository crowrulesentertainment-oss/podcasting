# Phase 3.100 — Collection sync recovery client integration

**Status: in-memory client contract integration; no production UI, browser storage, network, or live account data.**

Phase 3.99 established safe rebase decisions. Phase 3.100 connects those decisions to the existing collection sync queue.

## Integrated behavior

- Finds only a queued operation already marked `conflicted`.
- Verifies that the queued operation, current server snapshot, and active client belong to the same account and collection.
- Maps the sync client's operation envelope to the recovery contract and maps approved safe rebases back into the client envelope.
- Replaces an old conflicted queue item with a fresh pending operation ID and the latest server revision.
- If the desired membership is already present/absent, removes the stale queue item and records it as already satisfied.
- Leaves reorder/rename/delete review cases and deleted collections queued and untouched.
- Preserves a local resolution record containing the original conflicted operation and replacement ID/reason.

## Client API additions

- `replaceConflicted(oldOperationId, replacement)`: replaces only an existing conflicted item, requiring a fresh ID and identical owner/collection.
- `discardConflicted(operationId, reason)`: removes only a conflicted item after a terminal resolution such as already-applied.
- `inspect()` now includes `resolvedConflicts` so callers can present local resolution history.

The integration helper is `prototypes/collection-sync-recovery-client.js`. It does not flush automatically. The host application must explicitly decide when to call the client's existing `flush` method.

## Verification

`supabase/tests/phase-3.100-collection-sync-recovery-client.test.ts` covers safe replacement, already-satisfied operations, manual-review retention, deleted collection quarantine, cross-account/collection rejection, and fresh operation ID enforcement.

## Boundaries

This remains a deterministic in-memory contract, not an activated Listener Studio feature. No browser UI, IndexedDB/localStorage persistence, Supabase schema, RLS, API endpoint, network call, or production page is changed. It does not verify live backend behavior. Production activation still requires explicit approval and the separately documented staging/security prerequisites.
