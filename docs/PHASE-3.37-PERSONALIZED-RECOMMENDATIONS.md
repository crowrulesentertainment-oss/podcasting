# Phase 3.37 — Personalized Listening Recommendations

## Features
- Uses selected topic interests as an additional recommendation ranking signal.
- Retains existing listening history/category affinity and network ranking signals.
- Explains recommendation relevance when an interest, listening category, or network ranking contributes.
- Supports dismissing an individual suggestion and restoring dismissed suggestions.

## Privacy and data
Interest preferences and dismissed show IDs are stored in browser localStorage under account-scoped keys. Existing podcast and ranking reads remain unchanged. No new tables, migrations, RLS/grants, or server-side notification delivery are added.

## Validation
The sitewide regression suite checks controls, ranking rationale, and dismissal/restore behavior. Disposable PostgreSQL integration remains isolated from production.
