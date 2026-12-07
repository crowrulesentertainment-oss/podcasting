# Phase 3.44 — Listener Collection Experience Enhancements

## Custom collection experience
- Add a short, editable description.
- Choose one of four built-in artwork styles (Crimson, Gold, Ice, Raven).
- Reorder shows using accessible move-up and move-down controls.
- Queue the latest published episode for each show using the existing player queue API.
- Share collection details only after an explicit Share action. Native device sharing is preferred; clipboard copy is the fallback. No public collection URL or automatic publication is created.

## Storage and privacy
Existing account-scoped browser storage is retained. Older custom collection records remain valid; missing description/artwork fields receive display defaults. Sharing is user initiated and does not change collection visibility or publish a profile feed. No database tables, migrations, RLS policies, grants, or production configuration are changed.

## Validation
Regression tests cover collection metadata, artwork styling, ordering, playback queue integration, and explicit share actions.
