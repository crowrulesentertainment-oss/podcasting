# Phase 3.196 — Private Identity Trust Boundary

## Design

Added `prototypes/trusted-playlist-queue-session.js` as the composition root for a trusted queue session. It creates the lifecycle and its identity sink inside one closure, passes that private sink to the Auth bridge, and returns only the operational/read-only session API.

The returned object exposes start/stop, state inspection, aggregate diagnostics, and the synchronization gate. It does not expose the lifecycle object, the identity sink, or any method that accepts a caller-supplied identity. The only code path that sets the private active identity is the bridge's `getUser()`-verified bind operation.

The existing `createPlaylistQueueLifecycle` remains available for isolated legacy contract tests and other prototype tests; it is not the secure composition root and must not be used as a production identity boundary. Future application integration must instantiate the trusted session factory inside a private application module and expose only its safe operational methods.

## Verification

Deno tests cover:
- No identity setter, lifecycle, or identity sink is reachable from the returned session.
- Auth callback payloads cannot choose the active account; the bridge re-reads the current identity through `getUser()`.
- Sign-out clears the private identity.
- Synchronization remains disabled even after a verified identity bind.
- Malformed Auth identity fails closed.

The workflow also runs the Phase 3.195 lifecycle-bind failure regressions to guard the prior race fix.

## Limits

This is a JavaScript module encapsulation boundary, not a defense against malicious code with arbitrary same-origin execution, compromised dependencies, or direct modification of the application bundle. Production integration must keep the factory in a trusted module and never export its private lifecycle or bridge adapter.

No Listener Studio page imports this factory. No production Supabase project, credentials, Auth sessions, database, Storage, schema, RLS, grants, Edge Functions, or user data were accessed or changed. Queue sync remains disabled.
