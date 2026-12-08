# Phase 3.202 — Authentication Race Conditions and Recovery

## Scope

Added a real-browser stress harness for the authenticated queue runtime. The tests use synthetic Auth providers and disposable browser pages; no Supabase project is contacted.

## Coverage

- A delayed initial `getUser()` response cannot restore an identity after sign-out invalidates its generation.
- Rapid account changes serialize verification and allow only the newest generation to bind.
- A temporary Auth verification failure locks the runtime; a later Auth event can recover only after a fresh successful `getUser()`.
- A newly created runtime (reload simulation) begins without inherited identity and verifies the current account before diagnostics become available.

The same cases run in Chromium, Firefox, and WebKit.

## Boundaries

These are browser-executed synthetic Auth tests, not live Supabase Auth, refresh-token revocation, real network interruption, RLS, or physical-device tests. The tests do not integrate the queue into Listener Studio. Production Supabase, user data, schema, and policies are untouched; queue synchronization remains disabled.
