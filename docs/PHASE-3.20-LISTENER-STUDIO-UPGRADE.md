# Phase 3.20 — Listener Studio Upgrade

## Delivered
- Added a listening insights panel with a consecutive-day streak, top show, and top category.
- Insights are derived from the existing latest 60 listener-history records and published catalog data; they do not claim to be lifetime analytics.
- Grouped recent listening history into date-labeled activity sections.
- Added playlist search and sorting by recently updated, name, or oldest first.
- Added saved-episode counts to each playlist card.
- Existing playlist creation, private-by-default behavior, playback queue, resume progress, and save-to-playlist controls remain in place.

## Data and privacy boundaries
- Reuses existing owner-scoped listener history, playback progress, follow, playlist, and playlist-item reads.
- No new tables, schema changes, migrations, grants, RLS changes, ranking writes, listening-statistic writes, or production configuration changes.
- No additional personal data is sent to external services.

## Validation
- Added regression assertions for insight fields, history grouping, playlist search/sorting, and saved-item counts.
- GitHub Actions type-checks the Listener Studio module and runs the existing navigation/search/discovery contract suite.
- Browser-level and multi-account end-to-end tests remain separate follow-up validation.
