# Phase 3.38 — Listener Discovery & Recommendation Feedback

## Features
- Like a recommended show or signal fewer recommendations like it.
- Ask for more or fewer recommendations from a category.
- Feedback influences recommendation ranking alongside existing interests, listening affinity, and network rankings.
- Recent suggestions are recorded locally and deprioritized in the next recommendation refresh.
- A Recently Recommended shelf provides links back to recent suggestions.

## Storage and privacy
Feedback and recent suggestion history are stored in browser localStorage under an account-scoped key. No new database tables, migrations, RLS/grants, or server-side delivery changes are made.

## Validation
The sitewide regression suite checks feedback controls, local persistence, ranking signals, and the recent suggestions shelf. PostgreSQL integration runs against disposable CI resources only.
