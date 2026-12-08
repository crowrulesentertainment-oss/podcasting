# Phase 3.165 — Playwright Browser End-to-End Testing

**Scope:** real Chromium browser automation against the local static site and synthetic-only Listener Studio simulator.

## Automated scenarios
1. Pending playlist creation survives a full page reload and can subsequently be sent.
2. Switching from synthetic account A to B blocks the queued operation before the fake server receives it.
3. Lost-response retry reuses the same operation UUID and verifies the server revision increments only once.
4. Stale revision is surfaced as a conflict and requires explicit discard/review.
5. Mobile-width viewport and keyboard focus smoke check.
6. Phase 3.164 reload marker survives a full browser reload.
7. Two independent tabs contend for a Web Lock; the second cannot enter until the first releases it.
8. Browser capability panel exposes secure context, IndexedDB, Web Locks, and secure UUID support.

## Execution
GitHub Actions installs Playwright and Chromium, serves the repository locally with Python's static HTTP server, and runs `npx playwright test`. Trace, screenshot, video, and HTML report outputs are retained as a workflow artifact for 14 days.

## Boundaries
- No Supabase client, production credentials, hosted API, or production database is used.
- Tests use synthetic account IDs and Phase 3.163 browser-local simulation keys.
- Browser E2E is not a production integration or staging rehearsal.
- CI Chromium results do not establish Firefox, WebKit, physical mobile-device, assistive-technology, or human accessibility validation.
- Production remains NO-GO until production RPC/schema/exposure/grant/RLS verification, a hosted staging rehearsal, manual browser/mobile/accessibility validation, and explicit cutover approval are complete.
