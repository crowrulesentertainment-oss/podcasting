# Phase 3.203 — Authentication Recovery Resilience

## Scope

Adds a bounded, identity-free retry/backoff coordinator as an isolated prototype primitive. It does not replace Supabase Auth verification and is not yet wired into Listener Studio or the authenticated queue runtime. A caller must supply a retry callback that independently re-verifies identity.

## Coverage

- Escalating retry delays with a finite attempt budget.
- Duplicate failure coalescing: only one retry callback remains pending.
- Recovery invalidates queued callbacks and resets the retry budget.
- Stop cancels pending work.
- Cross-browser checks confirm repeated synthetic Auth failures keep queue diagnostics locked, callback identity claims are ignored, and diagnostics appear only after a fresh successful Auth verification.

## Validation boundaries

Tests use synthetic Auth providers, deterministic fake scheduling, and disposable Chromium/Firefox/WebKit contexts. They do not simulate real network transport or Supabase token refresh/revocation, and they do not establish production RLS behavior. Phase 3.201 cross-tab Firefox failure remains separately unresolved; this phase does not mark it fixed.

No production Supabase project, schema, user data, Listener Studio code, or production queue is accessed or changed. Queue synchronization remains disabled.
