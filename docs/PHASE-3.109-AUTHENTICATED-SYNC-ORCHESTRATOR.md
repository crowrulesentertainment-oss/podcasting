# Phase 3.109 — Authenticated Listener Sync Orchestrator

## Delivered

Adds `prototypes/listener-sync-auth-orchestrator.js`, a framework-neutral lifecycle coordinator around Supabase Auth and the persistent per-account sync queue.

- Subscribes to Auth state changes before resolving the initial session.
- Uses event sequencing so a delayed initial `getSession()` result cannot overwrite a newer sign-in/sign-out event.
- Serializes queue lifecycle transitions.
- Creates/reuses queues by authenticated user ID only.
- Restores and resumes only after the matching account is known.
- Persists and pauses the previous account queue before switching accounts or signing out.
- Ignores duplicate same-account `SIGNED_IN` and `TOKEN_REFRESHED` events rather than restoring the queue again.
- Does not persist tokens or include token material in lifecycle status.
- Exposes a read-only current account/queue view and a dispose method.

The queue adapter's token provider must independently read the current Supabase session at send time, verify the current session user matches the requested owner, and return only that session's current access token. The orchestrator deliberately does not cache tokens.

## Tests

`supabase/tests/phase-3.109-auth-sync-orchestrator.test.ts` covers initial session restore, duplicate auth events, sign-out persistence, account switching order, stale initial-session races, and recovery-required behavior.

These are synthetic Deno contract tests. They do not connect to live Supabase or validate production RLS, grants, RPCs, or deployed schema.

## Known boundary

This orchestrator is not yet imported by `assets/js/app-shell.js` or production Listener Studio. Existing playlist writes remain unchanged. It does not schedule automatic flushes; a future UI integration must explicitly request flush after authenticated restore and respect offline, lock, conflict, and recovery states.

No production Supabase changes, migrations, production activation, or hosted services were performed.
