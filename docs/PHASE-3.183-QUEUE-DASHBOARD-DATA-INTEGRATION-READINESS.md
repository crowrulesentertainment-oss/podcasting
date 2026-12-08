# Phase 3.183 — Queue Dashboard Data Integration Readiness

**Status: isolated contract and test harness only. Production integration remains NO-GO.**

## Scope

Introduces an explicitly injected, read-only queue data-source boundary for future dashboard integration. It does not initialize Supabase, add a client, make network requests, connect Listener Studio, or activate queue synchronization.

## Read adapter contract

- The caller injects a source exposing exactly one capability: `readQueueRecords({ accountId })`.
- Account identity is obtained only from the trusted lifecycle's currently bound, verified account state. The UI cannot supply or override it.
- Signed-out or locked state returns an empty locked dashboard without calling the source.
- Every returned record must match the bound account; any mismatch rejects the entire response.
- The adapter converts records through the existing privacy-minimized dashboard model. Raw payloads, episode IDs, owner IDs, lease tokens, snapshots, worker IDs, and free-form transport details are not exposed.
- The feature flag remains false. This adapter provides no synchronization, retry, reconcile, acknowledgement, discard, or mutation capability.

The source interface is intentionally narrow. A future production source must be implemented and reviewed separately; this prototype does not prove server-side authorization merely because the caller passes an account ID.

## Contract tests

Run:

```sh
node supabase/tests/phase-3.183-queue-read-adapter.test.mjs
```

Tests cover signed-out no-read behavior, identity derived from lifecycle, account mismatch rejection, privacy minimization, write-capability rejection, malformed source response rejection, sign-out lock, and default-OFF feature gating.

## Production integration gate

Before any real data source can be connected:
1. Provision a genuinely separate staging Supabase project; the existing connected project is production and is not a staging substitute.
2. Define a server-authoritative, authenticated read contract with owner identity derived from verified JWT claims, not caller-supplied account IDs.
3. Review least-privilege grants, RLS, response allowlists, pagination/limits, and privacy logging.
4. Run isolated staging integration and cross-account adversarial tests.
5. Obtain explicit approval before any production schema, RPC, grants, RLS, integration, or feature activation.

No production Supabase calls or writes are part of this phase.
