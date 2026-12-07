# Phase 2.0 — Creator Growth and Analytics

## Implemented
- Added a Creator Analytics section to Creator Studio.
- Uses creator-authorized episode rows already loaded from `podcast_episodes`.
- Reads existing `total_plays` and `play_count` counters, preferring `total_plays` when present.
- Shows published episode count, recorded play total, published comment count, and number of managed shows.
- Shows up to ten published episodes sorted by their existing recorded play counters.
- Preserves the existing creator membership and episode RLS access path.

## Data meaning and limitations
- Recorded plays are the existing episode counters. They are not deduplicated listeners, verified downloads, unique audience, or time-series listening events.
- Published comment count reflects the current read-only published-comment inbox query (up to 100 comments).
- Listener history and playback progress remain private to each listener under existing RLS and are not queried for creator analytics.
- No geographic data, retention curves, daily/weekly play trend, or audience demographics are inferred.

## Future backend requirements
- A server-side aggregate analytics view or RPC with verified creator ownership is required for time-series plays, unique listeners, retention, and geographic breakdowns.
- Any additional analytics must be privacy-reviewed and should avoid exposing individual listener histories.

## Safety and verification
- No SQL, schema, policies, grants, Realtime publication, Storage, Edge Functions, or production settings were changed.
- Browser E2E and authenticated creator-account testing remain pending.
- Root countdown `index.html` remains unchanged.
