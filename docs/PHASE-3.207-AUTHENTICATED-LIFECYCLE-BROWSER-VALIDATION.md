# Phase 3.207 — Authenticated Lifecycle Real-Browser Validation

## Scope
Exercises the Phase 3.206 composition adapter in real Chromium, Firefox, and WebKit browser engines using two same-origin tabs per browser. All Auth users, sessions, queue rows, storage failures, retries, and BroadcastChannel messages are synthetic.

## Coverage
- Independent initial Auth verification in two tabs and account switching from A to B.
- Transient Auth failure, one bounded retry signal, and fresh authoritative `getUser()` verification.
- Storage failure returns locked diagnostics with zero counts.
- Forged broadcast identity/token fields cannot establish an owner; tabs still independently verify.
- Repeated close, retry cancellation, Auth unsubscribe, and refusal to restart a closed adapter.
- Queue synchronization remains hard-disabled by the Phase 3.206 adapter.

## Validation boundaries
This is real-browser execution of synthetic dependencies, not live Supabase Auth, JWT refresh/revocation, RLS, real user data, production Listener Studio, physical-device, or assistive-technology validation. No Supabase calls, database writes, schema changes, grants, RLS changes, or production integration are performed.

## Separate known issue
The legacy Phase 3.201 cross-tab test has a recurring Firefox account-switch timeout. Phase 3.207 validates the newer composed adapter independently; it does not silently waive or claim to repair that older test.
