# Phase 3.49 — Collection Sync Conflict Resolution Design

## Status and scope

This phase defines the listener-facing decisions for resolving cross-device collection conflicts before a real synchronization service is implemented. It is a product and interaction contract only. No listener UI, production sync, database schema, migrations, RLS, grants, or network behavior is changed.

## Resolution principles

1. Never silently discard a listener's edit.
2. Keep the latest server-confirmed snapshot recoverable until the listener chooses a resolution.
3. Explain the conflict in plain language; do not expose revision numbers or operation IDs as the primary message.
4. Make the safe action obvious, but never select a destructive action automatically.
5. Keep account boundaries strict. A conflict or recovery action is scoped to the signed-in owner.
6. Preserve stable show IDs and the listener's intentional ordering.

## Conflict categories and recommended behavior

| Situation | Listener-facing explanation | Safe default | Available decisions |
| --- | --- | --- | --- |
| Two devices reorder the same collection | "This collection was rearranged on another device." | Keep both versions available; do not overwrite | Keep this device's order; use the other device's order; review and arrange |
| One device removes a show while another adds it | "Your devices changed this collection in different ways." | Merge independent item changes; show a review summary for add/remove of the same show | Keep removed; restore show; review changes |
| A show was removed remotely but remains in an offline queue | "A saved show was removed elsewhere." | Respect the latest removal; retain a recoverable local suggestion | Leave removed; add it back |
| Collection deleted while another device is offline | "This collection was deleted on another device." | Keep it deleted; preserve a local recovery copy temporarily | Confirm deletion; restore as a new collection |
| Collection name/description/artwork changed on two devices | "Collection details changed on another device." | Preserve both drafts until selected | Keep this version; use updated version; edit details |
| Account changes during pending sync | "These changes belong to a different account." | Pause queue and never upload across accounts | Sign back into original account; export local changes; discard local queue |

## Review panel requirements

A conflict review surface should include:

- Collection name and last-known update context, expressed in local time only when a reliable timestamp exists.
- A concise reason for the conflict.
- Side-by-side or stacked summaries of "This device" and "Other device" changes.
- Item-level added, removed, and reordered indicators.
- Explicit primary action and a non-destructive "Review changes" action.
- A clear explanation before restoring a deleted collection: restoration creates a new collection ID and does not reverse the original tombstone.
- An undo/recovery window for local discarded drafts where feasible; never imply that server deletion is reversible unless a recovery copy exists.
- Accessible labels, keyboard navigation, screen-reader announcements, and mobile-sized controls.

## Merge rules

- Independent additions are unioned by stable show ID, with deterministic insertion order based on accepted operation order.
- Independent removals are applied to the current set. Duplicate add/remove operations are no-ops and must not create a new collection revision.
- Add and remove of the same show across devices is a conflict requiring a visible choice; a timestamp-only winner is not acceptable.
- Reorder is an atomic whole-list operation. If its base revision is stale, return a conflict and preserve both candidate orders.
- A reorder candidate must contain every current show exactly once. Removed or newly added items require a review/merge step before a new order can be committed.
- Metadata edits are field-aware where possible. Concurrent edits to the same field require a choice; independent fields may merge.
- Every accepted user decision becomes a new operation with a stable idempotency key and the latest acknowledged base revision.

## Deletion and restoration

- A deletion creates a tombstone; stale offline operations cannot recreate the same collection.
- A restore action creates a new collection with a new ID, copied only from a locally retained or explicitly selected recovery snapshot.
- The restored collection starts with a fresh revision and is owned by the currently authenticated account only after explicit confirmation.
- If no recoverable snapshot exists, present the limitation and do not offer a misleading restore action.
- Export remains a user-controlled recovery route; never silently export or share private collection data.

## Queue and account-switch behavior

- Pending operations are partitioned by authenticated user ID.
- On sign-out or account switch, pause delivery immediately and keep the prior user's queue isolated.
- Never rebind queued operations to the newly signed-in user.
- On reconnect, replay operations in order using the same operation IDs; require acknowledgement before removing them from the queue.
- If the server accepted an operation but the acknowledgement was lost, retrying the same operation ID must return the prior result.
- A failed or ambiguous operation remains visible as pending/review-required; do not drop it.

## Telemetry and privacy

- Record aggregate outcomes (merged, reviewed, restored, discarded, retry) without collection names, show titles, descriptions, or artwork.
- Do not include private collection contents in analytics, logs, email, or crash reports.
- Provide a user-visible sync status and a way to inspect pending changes before rollout.
- Any future telemetry must be opt-in or privacy-reviewed and must not be a prerequisite for collection use.

## Acceptance tests required before implementation

1. Same-show add/remove collision asks the listener instead of silently choosing a winner.
2. Concurrent reorder preserves both candidate orders and prevents stale replacement.
3. A deleted collection remains deleted when an old device reconnects.
4. Restore creates a new ID and does not clear the old tombstone.
5. Account switch pauses and isolates the previous account's queue.
6. Retry after lost acknowledgement does not duplicate the operation.
7. No-op add/remove does not increment the revision.
8. Review and recovery controls are keyboard and screen-reader accessible.
9. Conflict choices cannot access or mutate another account's collections.
10. Canceling review preserves both local and server-confirmed snapshots.

## Explicit exclusions

- No production tables, migrations, RLS policies, grants, API exposure, or Supabase writes.
- No live browser storage migration, sync worker, notification delivery, or listener-facing UI.
- No automatic conflict resolution for same-item add/remove or concurrent whole-list reorder.
