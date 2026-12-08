# Phase 3.194 — Auth Lifecycle Simulation

## Scope

Exercises the Phase 3.193 trusted identity bridge with isolated in-memory Supabase Auth and lifecycle mocks. No real Supabase client, credentials, project, network, browser storage, or production account is used.

## Scenarios

- Expired/revoked session represented by a missing verified user.
- Token refresh and account switch, with identity re-read through `getUser()` rather than trusted from the callback payload.
- Two independent tabs with separate bridge/lifecycle instances.
- Network/Auth failure during verification, fail-closed behavior, and recovery after a later auth event.
- Sign-out while verification is pending; late results must not restore the account.
- Reload represented by constructing a new bridge, which starts unbound and verifies again.
- Rapid successive auth events; the latest generation wins.
- Auth failure during refresh clears any previous account binding.

## Results and limitations

These are deterministic mock-based contract simulations, not tests against a real Supabase Auth server, browser tabs, token expiry, refresh-token rotation, cross-tab storage events, or a real browser reload. They do not prove that a network failure can be distinguished from an expired session in the current client SDK version. Real client-version semantics and multi-tab behavior remain a required disposable-environment validation before integration.

## Safety and release decision

The bridge remains a prototype and is not imported by Listener Studio. No production Supabase project was contacted. No Auth, database, Storage, schema, RLS, grants, Edge Functions, production data, or feature flags were changed. Queue synchronization remains disabled; no production cutover is authorized.
