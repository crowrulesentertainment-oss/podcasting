# Phase 3.204 — Combined Authentication Recovery and Cross-Tab Regression

## Scope

Adds an isolated browser regression that composes the existing authenticated queue runtime, cross-tab invalidation coordinator, and bounded recovery backoff helper. It does not integrate these prototypes into Listener Studio or enable queue synchronization.

## Scenarios

- Two independent tabs verify the same synthetic initial account.
- Sign-out invalidation locks both tabs and hides owner-scoped diagnostics.
- An account switch to a second synthetic account is broadcast as an identity-free invalidation signal.
- Both tabs experience one synthetic transient Auth verification failure and remain locked.
- A bounded retry callback triggers an Auth event; each tab must independently re-read its authoritative synthetic Auth provider before diagnostics return.
- Forged account and token fields in a cross-tab message are ignored as identity claims.

## Validation boundaries

The test uses synthetic Auth providers, synthetic UUIDs, a disposable local HTTP server, and isolated Chromium, Firefox, and WebKit contexts. It does not contact Supabase, exercise real token refresh or revocation, prove server-side RLS, test physical devices or assistive technology, or establish production readiness.

No production Supabase project, schema, user data, Listener Studio code, or production queue is accessed or changed. Production activation remains a separate decision requiring explicit approval.
