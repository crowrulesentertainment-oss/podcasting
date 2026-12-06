# Phase 2.59 — Browser CI Stabilization & Regression Repair

## Purpose
Repair deterministic test-fixture and expectation defects surfaced by the previous Playwright run, without weakening the underlying product assertions or changing production behavior.

## Fixes in this phase
- Listener Studio fixture now defines both synthetic episode rows inside the mocked Supabase ESM module. The test expectation reflects the two public free episodes supplied by the fixture.
- Signed-out Community test targets the explicit `[data-community-signin]` element. It no longer ambiguously matches both the global sign-in prompt and the per-circle sign-in action.
- PWA test expects the intentional install/start destination `./index.html`, matching the primary CrowRules Podcasting homepage and the manifest.
- Shared navigation test compares the authored relative href with the normalized route path, rather than expecting a leading slash that the HTML does not contain.
- Shared audio-player test waits for module/network initialization and verifies the actual auto-start behavior before exercising pause, resume, seek, rewind, forward and close controls.
- Auth flow selector was narrowed to the login card's visible signup link in the preceding Phase 2.58 work.

## Validation context
The earlier browser run exposed multiple deterministic test failures, including an undefined second episode in the Listener Studio mock, strict-mode duplicate link matching, an outdated PWA start URL expectation, a relative-href mismatch, and a player test that expected a manual Play state after the player had already auto-started. These are test contract defects; the fixes preserve the intended product behavior.

The latest candidate workflows were triggered after the fixes. Their final status must be checked on the resulting branch head before this phase can be called green. PostgreSQL and browser checks are independent; passing one does not imply the other passed.

## Boundaries
- All work remains on `podcasting-2027`.
- No production Supabase records, Auth settings, RLS policies, grants, schema, Edge Functions, Storage, secrets or feature flags were changed.
- Listener account sync remains inactive and unwired.
- This phase does not activate production or enable new user-facing features.
