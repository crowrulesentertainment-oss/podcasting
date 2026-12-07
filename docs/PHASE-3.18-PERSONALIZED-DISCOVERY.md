# Phase 3.18 — Personalized Discovery

## Delivered
- Added a "Picked for you" area to the public Discover page.
- Signed-in listeners receive published show recommendations informed by their existing followed-show and listening-history records.
- Followed shows and shows represented in the listener's recent history are excluded so the section emphasizes discovery.
- Category affinity is the primary personal signal; the existing ranking view, featured status, and existing play totals are secondary signals.
- The existing Listener Studio personalization preference is respected. Signed-out visitors receive a Listener Studio sign-in path, and listeners with no history receive a starter mix.
- Recommendation cards reuse the existing podcast cards and detail routes.

## Data and safety boundaries
- Reuses existing follow, listening-history, ranking, and published podcast catalog objects.
- User-owned reads are filtered by the current authenticated user and continue to rely on existing Supabase Auth/RLS policies.
- Public recommendations only use shows already loaded from the published catalog.
- No new tables, migrations, grants, RLS changes, ranking writes, listening-statistic changes, or production configuration changes.
- Ranking data is optional; if unavailable, recommendations continue using personal category affinity, featured status, and existing play totals.

## Validation
- Added regression assertions for the Listener Studio preference, owner-scoped history/follow reads, followed/recent-show exclusions, published-only catalog, and ranking-view reuse.
- GitHub Actions type-checks the Discover module and runs the navigation/search/discovery regression suite.
- This is source/contract validation, not a full signed-in browser E2E test across multiple accounts.
