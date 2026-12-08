# Phase 3.193 — Trusted Supabase Auth Identity Bridge

## Deliverable

Adds `prototypes/supabase-queue-identity-bridge.js`, an injectable bridge between Supabase Auth and the offline queue lifecycle. It is a prototype and is not imported by Listener Studio.

## Identity rules

- The bridge derives identity exclusively from `supabase.auth.getUser()` results. It ignores user/session objects passed to auth-state callbacks.
- The authenticated user ID must be a valid UUID. Missing users, Auth errors, malformed IDs, and verification exceptions leave the lifecycle locked.
- Auth callbacks remain synchronous. Verification is deferred through an injected scheduler so `getUser()` is not called while Supabase is holding its auth callback lock.
- Verification generations are serialized. A stale response cannot rebind a prior account after a newer auth event or sign-out.
- `SIGNED_OUT` invalidates the active generation and locks the lifecycle immediately.
- Stop unsubscribes and prevents later callback events from rebinding.
- Access tokens and session objects are never stored, returned, or passed to the queue lifecycle.

## Test coverage

Deno tests cover initial verified binding, Auth failure, missing/malformed users, ignored callback payloads, deferred verification, account change, immediate sign-out lock, stale response suppression, unsubscribe behavior, and token non-exposure.

## Integration decision

**Not integrated into production Listener Studio.** The existing Listener Studio auth flow and playlist writer remain unchanged. Before any integration, review the exact installed Supabase JS version's `getUser()` semantics, test real session expiry/refresh and cross-tab behavior in a disposable environment, and wire this bridge only behind a separately approved feature gate. The lifecycle API's `verified: true` flag is an internal trust assertion; production callers must not expose a path for browser input to set it.

## Safety

No Supabase project was contacted. No credentials, Auth sessions, database, Storage, schema, policies, grants, Edge Functions, or production data were accessed or modified. Queue synchronization remains disabled; no production cutover is authorized.
