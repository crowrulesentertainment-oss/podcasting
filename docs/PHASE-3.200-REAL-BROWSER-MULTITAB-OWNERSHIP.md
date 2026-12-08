# Phase 3.200 — Real Browser Multi-Tab Ownership Validation

## Scope

Runs the actual IndexedDB store and offline queue in Chromium, Firefox, and WebKit. Each engine uses two real browser pages in one browser context, a unique temporary database name, and synthetic account UUIDs. A local HTTP server serves only repository files and the test fixture.

## Browser scenarios

For each browser engine, the suite verifies:
1. Two pages share a same-origin IndexedDB database.
2. Account A and Account B can persist records in that shared database while owner-scoped reads return only the matching account's records.
3. A reload does not erase the queued record.
4. Two tabs concurrently attempting to claim the same account's queued operation produce exactly one successful claim.
5. A different owner cannot acknowledge the first account's claimed operation, even when it has the operation ID and lease token.
6. The correct owner can acknowledge its operation without changing the other owner's record.
7. Expired-claim recovery for Account B leaves Account A's claim untouched.
8. When IndexedDB access is blocked by browser policy, the storage operation fails closed rather than silently succeeding.

## Execution

GitHub Actions installs pinned Playwright 1.56.1 and the Chromium, Firefox, and WebKit browser engines, then runs:

`node supabase/tests/browser/phase-3.200-multitab-ownership.mjs`

The script creates random, disposable database names and uses only synthetic UUIDs. The local HTTP server is closed after the test.

## Boundaries

This is real browser-engine validation of IndexedDB persistence and multi-tab transaction behavior. It does not exercise a real Supabase Auth session, real user login/logout, browser BroadcastChannel coordination, service-worker/background sync, physical mobile devices, or the production Listener Studio. Each tab supplies an owner ID to the queue API in the test harness; this does not establish a trusted production identity. Production authorization and RLS remain mandatory.

The tests do not validate browser quota exhaustion, storage eviction, private-browsing differences, crash recovery on physical devices, or cross-device synchronization. No production Supabase calls, schema/RLS/grant changes, production records, or Listener Studio integration are included. Queue synchronization remains disabled by default.
