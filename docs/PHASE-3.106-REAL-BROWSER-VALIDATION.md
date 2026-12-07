# Phase 3.106 — Real browser persistence and lock validation

## Scope

Adds a manual browser harness that exercises the actual browser IndexedDB implementation and Web Locks API. It is deliberately separate from the production Listener Studio pages and uses an isolated database name plus a synthetic account ID.

## Run

1. Serve the repository's `prototypes/` directory from localhost or HTTPS (ES modules and IndexedDB do not work reliably from a raw `file://` URL).
2. Open `listener-sync-browser-smoke.html` in a modern browser.
3. Choose **Test persistence across reload**. The page writes a synthetic queue record, reloads itself, and verifies the record after startup.
4. Open the same page in a second tab. In the first tab choose **Hold account lock**, then in the second tab choose **Try account lock**. The second tab should report that the lock was blocked.
5. Choose **Test schema metadata** to inspect the real IndexedDB database version and required object stores.
6. Choose **Remove test data** when finished.

## What this verifies

- Actual browser IndexedDB write/read and persistence across a full page reload.
- Actual Web Locks exclusion across tabs sharing the same origin and lock name.
- Presence of the expected `accountQueues` and `metadata` stores and schema version 2 or newer.
- Explicit cleanup of the isolated synthetic test record.

## What it does not verify

- This is a manual browser harness, not automated Playwright/WebDriver CI.
- It does not establish compatibility across every Chrome, Firefox, Safari, iOS, or Android version. Run the steps independently in each target browser.
- It does not simulate genuine browser storage quota exhaustion or all blocked-upgrade timing scenarios.
- It does not connect to Supabase, authenticate a user, read production data, or send operations to a server.
- It does not activate the queue in the live Listener Studio.

## Integration readiness

The persistent queue remains a prototype integration surface. Production integration requires a separate review of the real authenticated session lifecycle, adapter authorization and idempotency behavior, conflict confirmation persistence, storage failure UX, and multi-tab account switching. No production activation or Supabase changes are part of this phase.
