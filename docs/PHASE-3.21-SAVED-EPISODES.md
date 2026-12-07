# Phase 3.21 — Saved Episodes & Personal Collections

## Delivered
- Added a dedicated Saved Episodes collection in Listener Studio.
- Listeners can bookmark and unbookmark episodes from Continue Listening and listening history.
- Saved episodes can be searched and sorted by recently saved, oldest saved, or title.
- Each saved episode supports a private personal note.
- Saved entries can be played, removed, or added to an existing playlist.
- The Listener Studio stats and navigation include the saved collection.

## Storage and privacy
- Saved episode IDs and notes are stored in browser localStorage under a key scoped to the signed-in user ID.
- This is a device-local collection, not cross-device sync. Clearing browser storage removes these bookmarks and notes.
- Existing playlist collections continue to use the existing owner-scoped Supabase tables and RLS.
- No new backend table, migration, grant, RLS policy, or production setting was added.

## Validation
- Added regression tests for the collection UI, account-scoped storage key, bookmark actions, notes, and saved collection controls.
- GitHub Actions type-checks Listener Studio and runs the existing contract suite.
- Browser E2E and multi-device synchronization are not claimed by this phase.
