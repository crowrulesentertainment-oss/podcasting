# Phase 3.25 — Listener Listening Statistics & Personal Insights

## Delivered
- Expanded Listener Studio insights with recent-history listening time, completed episode count, average recorded listening duration, and current browser-session time.
- Added a seven-day listening trend and a top-five show list.
- All values are derived client-side from the existing latest 60 listener history records, current show metadata, and the Phase 3.24 sessionStorage counter.

## Accuracy and privacy
- Existing listener history query remains user-scoped through Supabase Auth and RLS; no broader query or new backend endpoint was added.
- Seven-day bars and top-show rankings are limited to the latest 60 history entries. They are a recent snapshot, not a lifetime or complete account analytics report.
- Session time is local to the current browser tab session. It is not merged into account history.
- No production schema, RLS, grants, migrations, or database records were changed.

## Verification
- Regression tests cover the insight display contract, source calculations, seven-day chart, and top-five ranking.
- Existing browser module type-check and disposable PostgreSQL integration workflow remain in place.
