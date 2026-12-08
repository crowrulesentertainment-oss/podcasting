# Phase 3.192 — Queue Integration Boundary Audit

## Result

The queue remains a prototype and is not connected to production Listener Studio. This phase added executable boundary tests and removed one unsafe prototype shortcut.

## Verified boundaries

- Production `assets/js/listener-studio.js` still uses its existing six direct playlist-table mutation call sites: playlist insert/update/delete and membership upsert/upsert/delete.
- Listener Studio does not import or invoke the queue lifecycle, offline queue, read adapter, full-sync integration, handoff, or the versioned sync sender.
- Queue lifecycle defaults to disabled, requires an explicit verified binding, and locks diagnostics after sign-out.
- Sign-out clears the active in-memory identity; it intentionally preserves locally persisted per-account queue records rather than deleting user data.
- The read adapter derives its account identifier from the lifecycle, rejects rows for another account, exposes only the injected read method, and keeps the feature gate disabled.
- The offline queue no longer exposes `retryUncertain`, which previously allowed an uncertain operation to be requeued without an authoritative reconciliation result. The recovery test now asserts that the direct shortcut is absent.

## Findings and integration blockers

1. **Listener Studio identity is not yet suitable for trusted queue binding.** Its current page session flow assigns `session.user` and has a `getSession()` fallback; it does not call `supabase.auth.getUser()`. Do not pass this identity into the queue lifecycle as `verified: true`. A future integration must obtain and validate the authenticated user through the trusted Auth API, handle auth-generation races, and bind only after that verification succeeds.
2. **The existing direct playlist writer remains authoritative in production.** Do not enable a second writer or dual-write. Any cutover needs a separately reviewed, explicit migration plan and idempotent server contract.
3. **An older prototype sync coordinator still maps thrown transport errors to retryable work.** It is not imported by production Listener Studio, but it must not be connected to production until uncertain outcomes are reconciled authoritatively and server-side idempotency is proven for the exact operation ID and payload.
4. **Sign-out does not erase offline queue records.** This is intentional preservation, not a security wipe. Any future UI must keep them inaccessible while signed out and must never rebind them to a different account.

## CI coverage

The new Node test workflow checks the production writer boundary, absence of queue imports, the current Auth identity limitation, default-off lifecycle behavior, sign-out locking, lifecycle-derived adapter identity, cross-account row rejection, and removal of the uncertain retry shortcut.

## Safety

No Supabase project was contacted. No production database, Auth, Storage, schema, policy, grant, Edge Function, or data was changed. No production feature flag was enabled. No production cutover was attempted or authorized.
