# Phase 3.99 — Collection sync conflict recovery

**Status: pure recovery helper and Deno contract tests; no live account or database access.**

Phase 3.98 intentionally records a stale-revision conflict under the operation's idempotency key. Replaying that same key returns the recorded conflict. Recovery therefore creates a **new operation ID** when a user-approved retry is appropriate.

## Automatic safe recovery

For a stale membership operation, the helper checks the latest server snapshot:
- `item.add`: if the show is already present, mark the intent fulfilled; otherwise append it at the current end and rebase against the latest revision.
- `item.remove`: if the show is already absent, mark the intent fulfilled; otherwise retry removal against the latest revision.

These membership operations do not replace the whole ordered list. Appending avoids silently imposing an obsolete positional preference.

## Explicit review required

- `item.reorder`: whole-list replacement can overwrite another device's ordering.
- `collection.rename`: concurrent naming intent needs a user choice.
- `collection.delete`: destructive intent must not be silently replayed.

The helper returns the current snapshot and original operation for review; it does not resolve or submit those changes.

## Safety boundaries

- Account and collection identity must match.
- Deleted collections reject rebasing.
- A fresh operation ID is required for a rebased request.
- Invalid snapshots and unknown actions fail closed.
- The helper is pure and does not persist, send network requests, or alter queued work.

This phase does not change the Phase 3.98 SQL contract, client queue implementation, or production Supabase schema. It defines a tested recovery decision seam for a later UI integration.
