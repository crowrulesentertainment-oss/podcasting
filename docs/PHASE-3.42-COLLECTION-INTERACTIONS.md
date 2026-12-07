# Phase 3.42 — Listener Collection Interaction

## Features
- Save or unsave each curated collection in account-scoped browser storage.
- Expand a collection to browse all matching shows; collapse it to the compact shelf.
- Follow an individual show without leaving Listener Studio.
- Queue the latest published episode available for each show in a collection, using the existing playback queue.
- Provide disabled/loading states and live status feedback during actions.

## Data and privacy
Saved collection identifiers are stored locally under a signed-in-account-specific key. Following uses the existing authenticated follows table and existing RLS policies. Queue actions read published episode metadata and pass playable tracks to the existing player. No new database tables, policies, grants, migrations, or notification behavior are added.

## Limitations
Queue actions add the latest available published episode per show, up to the catalog query limit. Shows without a published playable episode are skipped. Collection ordering remains based on the existing recommendation and network signals.
