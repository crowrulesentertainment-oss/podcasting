# Phase 3.201 — Cross-Tab Authentication Lifecycle and Session Isolation

## Scope

Added an isolated cross-tab invalidation coordinator and a real-browser harness using two pages in one browser context. The coordinator treats BroadcastChannel messages as invalidation signals only. It never accepts account IDs, session objects, JWTs, or user claims from a message. Each tab stops its local authenticated queue runtime and independently calls its own Auth `getUser()` through the runtime before exposing owner-scoped diagnostics again.

## Browser coverage

Chromium, Firefox, and WebKit tests cover:

- Two tabs independently verify the same synthetic signed-in identity.
- A sign-out invalidation locks both tabs and causes diagnostics to return locked/zero data.
- An account-change invalidation locks then re-verifies each tab against its own Auth provider.
- Forged user IDs and access-token fields in a BroadcastChannel message do not establish identity.
- Session invalidation with no current user leaves both tabs signed out and diagnostics locked.

## Message contract

The cross-tab message contains only protocol version, event name, and a per-tab nonce. Supported events are `SIGNED_OUT`, `ACCOUNT_CHANGED`, and `SESSION_INVALIDATED`. The nonce prevents a tab from processing its own message; it is not an authentication credential. The coordinator is a prototype helper and is not imported by Listener Studio.

## Validation boundaries

The browser harness uses synthetic localStorage-backed Auth providers, synthetic UUIDs, and a disposable BroadcastChannel. It does not connect to Supabase Auth, exercise actual refresh-token rotation/revocation, establish RLS behavior, or prove browser behavior on physical mobile devices. It does not test cross-tab logout behavior of the production Supabase client. BroadcastChannel delivery is a same-origin browser mechanism, not an authorization boundary; server-side authorization and RLS remain mandatory.

No production Supabase project, schema, RLS policy, user data, Listener Studio code, or production queue was accessed or changed. Queue synchronization remains disabled by default.
