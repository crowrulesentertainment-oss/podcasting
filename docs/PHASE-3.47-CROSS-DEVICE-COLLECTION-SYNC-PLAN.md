# Phase 3.47 — Cross-Device Collection Sync Planning

## Status

Planning and architecture only. No sync code, database objects, policies, grants, secrets, or production settings are changed in this phase.

## Audit findings

- Custom Listener Studio collections currently live in the account-scoped browser key `cr-listener-custom-collections-v1:<user.id>`. Saved discovery collection IDs use a separate account-scoped browser key.
- The custom collection model is show-oriented: `id`, `name`, `description`, `artwork`, `showIds`, and update metadata.
- Existing `cr_podcast_playlists_v5` and `cr_podcast_playlist_items_v5` are episode-playlist structures. Their rows reference episode IDs and their existing policies are owner-scoped. They are not an appropriate storage model for show collections.
- Existing `community_collections` is a bookmark-collection feature with a different purpose and contract. It should not be silently repurposed.
- The current browser-local export/import backup remains a useful portability and recovery path during any future sync rollout.

## Recommended architecture

### 1. Dedicated private collection records

Design a dedicated collection table, provisionally named `cr_listener_collections`, with:

- UUID primary key.
- `user_id` referencing `auth.users(id)` with delete behavior reviewed before migration.
- `name`, `description`, and constrained `artwork` value.
- `sort_order` for the listener's collection ordering.
- `revision` integer for optimistic concurrency.
- `created_at` and `updated_at` timestamps.

Use a separate collection-items table, provisionally `cr_listener_collection_shows`, with:

- UUID primary key and parent collection foreign key.
- Stable show/catalog identifier validated against the current catalog contract.
- `position` for explicit ordering.
- Unique constraint on collection plus show identifier.
- Cascading deletion only from the owning collection.

Do not store arbitrary media URLs, secrets, or copied catalog metadata as authoritative collection content. Resolve show display information from the published catalog at read time.

### 2. Authorization and API exposure

- Enable RLS on both new tables.
- Permit browser access only to the authenticated owner, using `auth.uid() = user_id` for parent rows.
- For child rows, authorize through an ownership check against the parent collection; do not trust a client-supplied owner ID.
- For updates, enforce both `USING` and `WITH CHECK` ownership conditions.
- Do not create public collection reads, sharing links, collaborator access, or anonymous policies in this milestone.
- Grant only the exact table operations required by the signed-in client.
- Supabase's 2026 Data API change means new public-schema tables may not be automatically exposed. Explicitly review Data API exposure and grants rather than assuming a new table is reachable.
- Never use the service-role key in browser code. Do not use user-editable Auth metadata as an authorization source.

### 3. Local-first synchronization

Keep browser-local collections as the immediate working copy and add a future sync adapter:

1. Load local collections immediately for responsive UI.
2. Fetch the signed-in user's remote collection snapshot after Auth is confirmed.
3. Reconcile local and remote records using stable IDs and per-record revision metadata.
4. Queue local edits while offline; mark pending, synced, or conflicted states.
5. Flush queued operations after connectivity returns and the authenticated session is still valid.
6. Retry transient failures with bounded exponential backoff and idempotent operation IDs.
7. Never silently discard a local-only collection or a remote-only change.

Do not treat browser storage as a trusted authority for identity or ownership. Re-check the current authenticated user before every remote write and clear account-scoped in-memory state on sign-out/account switch.

### 4. Conflict resolution

Use optimistic concurrency rather than last-write-wins:

- Each collection has a monotonically increasing `revision`.
- An update must include the revision the client last read.
- The database update succeeds only if that revision still matches; successful writes increment it.
- A stale revision returns a conflict state and the latest server snapshot.
- Present a comparison/recovery path so the listener can keep the remote version, keep the local version as a new copy, or manually reconcile.
- Collection-item order changes should be saved as one coherent ordered operation, not a sequence of independently racing position updates.
- Deletions need tombstones or equivalent versioned delete records until pending devices have reconciled, to prevent an old offline device from resurrecting deleted collections.

### 5. Migration and rollout

- Preserve current localStorage keys and existing JSON import/export support.
- First sync rollout should be opt-in, account-scoped, and reversible.
- On first enablement, show a preview of local and remote collections before merge.
- Keep a downloadable backup before migration.
- Never auto-replace remote data with an empty local browser state.
- Provide a tested rollback path that returns the user to local-only mode without deleting remote data.
- Test with two distinct Auth users and two browser contexts; prove cross-account reads and writes fail.

## Acceptance criteria for implementation phase

- Two devices signed into the same account converge after sync.
- Different accounts cannot read, update, or delete each other's collection records or items.
- Offline edits survive reload and reconnect.
- Concurrent edits trigger a visible conflict, not silent data loss.
- Deletes do not resurrect after stale-device reconnect.
- Sign-out and account switching do not leak cached collections.
- Import/export remains available as an independent backup route.
- Tests cover RLS, grants, API exposure, concurrency, retries, conflict recovery, and rollback.
- No service-role key is shipped to the browser.

## Current platform notes

Supabase's current guidance requires RLS for exposed tables and owner predicates in policies. Its 2026 Data API change also means public-schema table exposure must be explicitly checked. The design follows those requirements and intentionally avoids creating any database objects in this planning phase.

## Approval gate

Phase 3.47 does not authorize a migration, policy/grant change, hosted branch, sync deployment, or production activation. Those require a separate implementation review and explicit approval.
