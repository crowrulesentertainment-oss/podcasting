# Phase 3.180 — Queue Observability and Recovery Dashboard

## Scope
Adds a privacy-minimized dashboard view model and a guarded recovery controller for the isolated playlist offline queue. It is a prototype integration boundary, not a Listener Studio UI rollout.

## Dashboard model
- Aggregate counts for queued, claimed, uncertain, acknowledged, conflict, blocked, and discarded.
- Most recently updated records first.
- Shows short operation/playlist labels, action, status, attempt count, timestamps, and safe explanatory labels.
- Does not expose owner IDs, raw operation payloads, episode IDs, server snapshots, lease tokens, blocked-by identifiers, or free-form transport/server errors.
- Signed-out/locked view always reports zero counts and no records.
- Feature activation is reported from the account lifecycle gate; this phase does not enable it.

## Guarded recovery
- Requires a currently bound verified account.
- Requires the user to type the complete operation UUID before a recovery action.
- Uncertain reconciliation is delegated to the Phase 3.179 queue method. The dashboard does not create an authoritative result or contact a server.
- Conflict resolution supports only explicit discard of dependent operations. No automatic rebase or replay.
- Sign-out immediately prevents further controller reads or actions.

## Verification
Run `deno test supabase/tests/phase-3.180-queue-observability.test.ts`.
Tests cover aggregate counts, sensitive-field exclusion, locked state, verified-account gating, typed confirmation, explicit reconciliation, conflict discard, and sign-out.

## Safety boundary
No Listener Studio page, live Supabase client, network transport, status RPC, schema, migration, grant, RLS, production data, or production activation is modified. Tests use synthetic records and the memory queue store. The dashboard model is not a production admin console.
