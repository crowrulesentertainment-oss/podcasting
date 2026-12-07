# Phase 3.43 — Listener Saved Collections Studio

## Features
- A dedicated Listener Studio area lists saved curated discovery collections.
- Remove a saved curated collection without changing the underlying discovery shelf.
- Create named custom collections with duplicate-name protection.
- Add shows to custom collections from discovery shelves.
- Remove individual shows or delete an entire custom collection.

## Storage and privacy
Saved collection identifiers and custom collection names/show IDs are stored in browser local storage under signed-in-account-scoped keys. The feature does not publish collections or create a new profile feed. It does not add database tables, migrations, RLS policies, grants, or production data.

## Validation
The regression suite checks the studio controls, custom collection persistence contract, add/remove controls, and responsive styling.
