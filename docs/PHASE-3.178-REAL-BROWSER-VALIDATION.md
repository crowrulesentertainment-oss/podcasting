# Phase 3.178 — Real-Browser IndexedDB Validation

## Purpose
Validate the isolated Phase 3.176 IndexedDB adapter in actual Chromium and Firefox browser engines before any Listener Studio integration.

## Browser checks
- A queued operation persists after a full page reload.
- Two independent tabs racing to claim the same playlist produce only one active claim.
- A different account cannot list another account's queued records.
- Browser storage denial propagates as an error; there is no in-memory fallback.

## Run locally
`npm install --no-save playwright@1.56.1`
`npx playwright install chromium firefox`
`node supabase/tests/browser/phase-3.178-indexeddb-browser.mjs`

The script serves the checked-out repository on localhost and uses isolated, random database names. All data is synthetic and local to the browser test contexts.

## Limits
This is automated desktop-browser coverage on GitHub-hosted Linux runners. It is not physical-device/mobile Safari testing, assistive-technology testing, quota-exhaustion testing, or a guarantee across every browser version. Storage-denial is simulated by denying access to the IndexedDB factory; it does not simulate a browser vendor's exact private-browsing behavior.

No Supabase project is contacted. No production database, auth, RLS, grants, migrations, Listener Studio code, or production feature flags are changed. Production synchronization remains disabled and requires separate approval.
