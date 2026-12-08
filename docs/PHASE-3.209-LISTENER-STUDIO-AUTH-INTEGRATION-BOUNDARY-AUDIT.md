# Phase 3.209 — Listener Studio Authentication Integration-Boundary Audit

## Scope
Static review of the production Listener Studio entry point and the isolated Phase 3.206 lifecycle adapter. This phase does not modify production application code, connect the adapter, call Supabase, or change database/security configuration.

## Findings

### 1. The composed adapter is not connected to Listener Studio
- `assets/js/listener-studio.js` imports only the shared Supabase browser client.
- It does not import `authenticated-playlist-lifecycle.js`, the queue runtime, or the cross-tab coordinator.
- The Phase 3.206–3.207 adapter remains an isolated prototype/test artifact. No production queue synchronization is enabled.

### 2. Production Listener Studio currently trusts callback/session user objects for page activation
- The production auth listener responds to `INITIAL_SESSION`, `SIGNED_IN`, and `SIGNED_OUT`.
- It passes the callback's `session` directly to `activateListenerSession()`, which assigns `user=session.user` and begins account-scoped reads.
- The startup fallback uses `auth.getSession()`, not an independent `auth.getUser()` verification.
- This is not proof of an exploitable defect by itself, but it differs from the prototype's stronger rule that only an authoritative `getUser()` result may establish the in-memory owner identity.

### 3. The generation check is too late to guard all refresh side effects
- `activateListenerSession()` increments a generation and checks it only after `refresh()` resolves.
- `refresh()` mutates shared module-level profile/follow/history/progress/playlist/saved/catalog/notification state and calls `renderAll()` internally before returning.
- Therefore, an older refresh can potentially finish after a newer account activation and mutate shared state or render before the outer generation check runs. The current check prevents later handling in `activateListenerSession()`, but it does not cancel or fence side effects already performed inside `refresh()`.
- A stale refresh may also cross account boundaries because several helper functions read the mutable module-level `user` variable after awaits.

### 4. Sign-out hides the application but does not immediately clear every in-memory collection
- The no-session path clears `user` and `profile`, then hides the app and shows sign-in.
- Other module-level collections are not cleared in that path. They are not intentionally rendered while signed out, but retaining prior-account state in memory increases the importance of correct account-switch fencing and teardown.

## Required safe next step
Build a separate, synthetic application-harness test around the production Listener Studio auth/refresh orchestration. Cover:
1. A slow Account A refresh resolving after Account B signs in.
2. A slow A-side saved-episode/catalog/notification read resolving after B activation.
3. Sign-out while a refresh is in flight.
4. A stale refresh attempting to render after a newer generation is active.
5. Initial-session and startup-fallback ordering.
6. Auth callback session data versus authoritative `getUser()` verification.
7. Clearing prior-account in-memory collections on sign-out/account switch.

The harness must use fake Auth, fake query builders, synthetic users/rows, and isolated DOM. It must not contact the production Supabase project or read real user data.

## Validation status
- Phase 3.207 synthetic real-browser lifecycle adapter validation passed Chromium, Firefox, and WebKit on commit `70589d0e47a70e0f4eca17905d86c857a7f78644`.
- Latest GitHub Pages deployment passed on commit `a4938df918b7b911acfe588068dc5a7f9d2d49ff`.
- Phase 3.201 corrected rerun `48165967200` was still in progress at the time of this audit; its Firefox legacy regression remains open until the run completes.
- This static audit is not a production integration test, live Supabase Auth test, RLS validation, physical-device test, or assistive-technology test.

## Decision
**Production integration remains blocked.** The adapter is disconnected, and the production Listener Studio orchestration needs a synthetic race-condition harness and likely a separately reviewed refactor before any adapter integration. Queue synchronization stays disabled. No production changes or activation were performed.
