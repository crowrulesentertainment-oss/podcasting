# Phase 3.205 — Authentication Lifecycle Integration-Readiness Audit

## Scope

Static review of the Phase 3.197 private-identity runtime, Phase 3.201 cross-tab invalidation coordinator, Phase 3.203 bounded recovery helper, and Phase 3.204 browser harness. This phase does not integrate these prototypes into Listener Studio, enable queue synchronization, or contact Supabase.

## Findings

### 1. Core identity gate is fail-closed, with an important caller boundary

The runtime keeps the identity-binding capability in a closure and only accepts an owner from `auth.getUser()`. Auth callback session/user payloads are ignored. Generation checks prevent stale verification and stale diagnostics reads from publishing data after a lifecycle change. Queue synchronization defaults to disabled.

This is an in-memory client gate only. Server-side authorization and RLS remain mandatory for every remote read/write.

### 2. Cross-tab messages invalidate; they do not authenticate

The coordinator broadcasts only a protocol marker, event, and per-tab nonce. A receiving tab locks its runtime before it independently restarts verification. Forged identity/token properties are not consumed.

The nonce is an echo-suppression value, not a signature or authorization credential. Same-origin scripts can emit invalidation messages; this can cause a tab to lock/reverify (availability impact), but cannot establish another account identity through this protocol. The application must treat messages only as untrusted invalidation hints.

### 3. Recovery is not yet composed into the runtime

The bounded backoff helper is a separate primitive. The Phase 3.204 harness manually calls its retry callback, which emits a synthetic Auth event; that proves the pieces can be exercised together in a test, but does not prove there is a production lifecycle owner that reliably calls `fail`, `recover`, and `stop` at the correct Auth transitions.

Before integration, define one owner for the helper lifecycle and explicitly map Auth verification failures, successful verification, sign-out, account change, runtime stop, and tab teardown. Do not let multiple components independently schedule retries.

### 4. Retry callback rejection is not handled by the helper

The helper invokes `onRetry` without awaiting or catching a returned promise. If a future asynchronous callback rejects, the rejection can become unhandled. The integration must either provide a callback that handles its own errors or harden the helper and add a regression test before relying on asynchronous callbacks.

### 5. Diagnostics storage errors need an explicit UI contract

The runtime returns a locked, zero-count result when no verified owner exists and rejects stale reads after lifecycle changes. However, a rejection from `queue.list` currently propagates from `diagnostics()`. The UI integration must catch that error and render a neutral unavailable/locked state without stale counts or record details. A future helper change may normalize storage failures, but must not silently fall back to volatile storage.

### 6. Browser test coverage is synthetic

Phase 3.204 passed Chromium, Firefox, and WebKit with synthetic Auth providers. The harness verifies cross-tab invalidation, a transient verification failure, recovery-triggered Auth re-read, and forged identity-field rejection. It does not exercise actual Supabase token refresh/revocation, real network outages, application DOM integration, server-side RLS, physical devices, or assistive technology.

## Integration blockers

Do not connect these prototypes to Listener Studio until all of the following are addressed and reviewed:

1. A single lifecycle adapter owns runtime, coordinator, and backoff creation and teardown.
2. Async retry callback rejection and storage diagnostics errors have tested, fail-closed UI handling.
3. Real application sign-in/sign-out/account-switch event ordering is tested in an isolated app harness using a non-production Auth environment; production Supabase is not a test environment.
4. Queue mutations remain server-authorized and owner-scoped; client identity is never treated as authorization.
5. A separate explicit approval is obtained before any production activation or queue synchronization.

## Validation and safety boundary

- Static review only; no source/runtime behavior changed in this phase.
- Phase 3.204 browser workflow passed on commit `cda3938a89024bcb616ef680d85b8ec7a5bb6be8`.
- GitHub Pages build/deployment workflow passed for that same commit.
- No production Supabase calls, schema changes, writes, grants, RLS changes, user-data access, or Listener Studio integration were performed.
- Queue synchronization remains disabled by default.

## Decision

**Prototype integration readiness: conditional / not approved.** The identity and invalidation primitives have useful synthetic coverage, but lifecycle composition and error handling remain prerequisites. Next safe step: implement and test a single isolated lifecycle adapter with deterministic fake Auth, fake storage, and explicit teardown/error cases. Keep it disconnected from Listener Studio and production.
