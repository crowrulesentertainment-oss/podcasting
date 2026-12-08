# Phase 3.177 — Browser Integration Readiness

## Scope
Introduces a small, framework-independent account lifecycle and diagnostics gate for the isolated playlist offline queue. This is preparation only; Listener Studio does not import it.

## Account lifecycle
- A caller must bind the queue to an account only after obtaining a verified identity from Supabase Auth `getUser()`.
- The caller must not treat `getSession()` alone or user-editable metadata as proof of identity.
- No access token is accepted or persisted by this module.
- Sign-out clears the active in-memory account binding but deliberately retains that account's IndexedDB queue. Retention/purge remains a separate product decision.
- Switching accounts changes which account's queue can be inspected; it does not copy, replay, or delete records.

## Diagnostics
- Returns aggregate counts by queue state only.
- Signed-out diagnostics are locked and return zero counts.
- Does not expose operation payloads, playlist names, account identifiers, tokens, or server snapshots.

## Activation boundary
- `featureEnabled` defaults to `false`.
- Synchronization requires both an explicitly enabled gate and a verified active account.
- This module contains no transport, Supabase RPC, Listener Studio import, dual-write, or automatic fallback.
- Production remains disabled. Enabling the prototype in tests does not activate production.

## Verification
Run `deno test supabase/tests/phase-3.177-queue-lifecycle.test.ts`.
Synthetic tests cover verified-account binding, rejected unverified identities, account switching, logout retention, privacy-preserving diagnostics, default-off behavior, and the independent account requirement.

## Not included
No real-browser or physical-device tests, Supabase project calls, database changes, RLS/grant changes, Listener Studio edits, or production activation. A real-browser cross-tab suite and a deliberate retention/purge policy remain prerequisites.
