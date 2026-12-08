# Phase 3.195 — Auth Bridge Security and Integration Readiness Audit

## Finding and correction

The Phase 3.193 bridge already checked generation after an awaited lifecycle bind. The audit identified an additional failure path: a lifecycle implementation could partially bind an identity and then reject. If sign-out had invalidated the generation during that await, the previous catch path did not re-lock the lifecycle.

The bridge now attempts `lifecycle.signOut()` on every verification/bind exception, including stale generations. Verification tasks are serialized, so a stale task's cleanup completes before a later queued verification can bind a new account. The bridge's own generation and identity state are also invalidated on a current-generation failure.

## Regression tests

- A bind mutates lifecycle state, sign-out occurs while the bind is pending, and the bind then rejects. The final lifecycle must remain signed out.
- A current-generation bind rejection must fail closed.
- Missing lifecycle methods fail construction.
- Lifecycle rejects malformed IDs and any `verified` value other than boolean `true`.
- The feature-disabled lifecycle cannot synchronize even after a valid internal bind.

## Remaining integration blockers

- The lifecycle's `verified: true` argument is a trust assertion, not cryptographic proof. It must remain behind a private module boundary; untrusted browser code must never be able to invoke it with arbitrary IDs.
- This bridge does not itself validate JWT signatures. It relies on the Supabase Auth client's `getUser()` contract and must be checked against the exact pinned client version before integration.
- Mock tests do not prove actual cross-tab storage event ordering, refresh-token rotation, offline behavior, or browser process termination.
- Listener Studio's existing direct playlist writer and authentication remain unchanged. No queue dual-write or cutover.

## Safety and release decision

Prototype/test-only. No Supabase project or production credentials were used. No production Auth, database, Storage, schema, RLS, grants, Edge Functions, or user data changed. Queue sync remains disabled and no production integration is authorized by this phase.
