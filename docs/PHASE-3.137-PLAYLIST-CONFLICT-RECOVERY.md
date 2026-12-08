# Phase 3.137 — Persistent playlist conflict recovery

## Delivered
- Adds a dedicated IndexedDB store for unresolved/reviewed episode-playlist conflicts.
- Records are keyed by the owner + playlist pair and validated against both account and playlist identity.
- Persists the local snapshot, latest reviewed server snapshot, conflict ID, and recovery status.
- Adds explicit save, load, list, and remove operations.
- Uses account-scoped Web Locks; unavailable or contended locks fail closed.
- Interrupted browser sessions can restore a saved conflict by creating a new recovery instance and loading the same owner/playlist key.

## Safety boundaries
- This is local browser persistence only. No Supabase adapter, production Listener Studio wiring, server write, migration, or production data access is added.
- Invalid/cross-account records are reported as invalid and preserved for inspection rather than silently deleted or overwritten.
- Account switching is rejected by the recovery coordinator; another account's records are not returned by list.
- Conflict removal is explicit and owner-scoped.
- Browser IndexedDB and Web Locks behavior still needs manual real-browser validation; Deno tests use an injected in-memory store and fake locks.

## Verification
Run the Phase 3.137 tests through the dedicated GitHub Actions workflow. Production activation remains separate.
