# Phase 2.74 — Live-presence session ownership hardening

**Status:** Candidate-only draft and regression added; CI verification pending.  
**Production:** Not applied. No production objects or privileges changed.

## Change

The live Supabase audit found that both overloads of `private.podcasting_touch_live_presence_impl` performed an unconditional `ON CONFLICT(session_id) DO UPDATE`. An authenticated caller who knew another account's session UUID could therefore replace the existing row's owner and page metadata.

The candidate draft `supabase/drafts/20261206_phase_2_74_live_presence_session_ownership.sql` changes both overloads to update a conflicting row only when its existing `user_id IS NOT DISTINCT FROM auth.uid()`. The normal owner can still refresh their own session. An authenticated caller with a different user ID cannot take it over.

## Regression coverage

`tests/postgres/phase-2-74-live-presence-ownership.sql` creates a synthetic table and the pre-fix function signatures in the disposable PostgreSQL database, applies the candidate draft, and checks:

- User A creates sessions through both overloads.
- User B attempts to overwrite both known session UUIDs.
- The original owner and page/country metadata remain unchanged.
- User A can still refresh both sessions.

The test runs inside a transaction and rolls back. It has been added to `tests/postgres/run-integration.sh`, which refuses Supabase-hosted databases and requires the explicit disposable-database flag.

## Important remaining limitation

This change closes authenticated cross-account takeover. It does **not** distinguish one anonymous guest from another because all anonymous requests have `auth.uid() IS NULL`. A guest session UUID is still a bearer identifier. Before treating anonymous presence as strongly owner-bound, the design needs an additional unguessable per-session secret/token or a server-issued signed session credential, with a safe migration/rollover plan. This candidate patch deliberately does not pretend that null user IDs provide guest-to-guest isolation.

## Not yet changed

- Anonymous access to membership-growth and weekly visitor-pulse analytics remains pending until all frontend/backend call sites and product visibility requirements are mapped. Revoking access without that inventory could break live surfaces.
- Monthly reviewer leaderboard privacy mismatch remains pending explicit consent-contract design.
- Public media download metadata minimization remains pending client-contract review.

## Verification

CI is triggered by the candidate-branch commits. The local environment did not have `psql` installed, so no local PostgreSQL execution is claimed. The authoritative result will be the disposable PostgreSQL GitHub Actions run and Candidate Validation workflow.

## Production decision

No production activation. Do not apply the draft to the live Supabase project. The next step is to obtain green disposable CI, then map analytics RPC callers and design the anonymous session credential before further changes.
