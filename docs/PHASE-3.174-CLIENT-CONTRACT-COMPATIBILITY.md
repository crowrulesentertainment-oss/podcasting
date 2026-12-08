# Phase 3.174 — Client Contract Compatibility

## Scope
This phase verifies that the Listener Studio playlist adapter emits the exact request shape accepted by the Phase 3.171 disposable RPC fixture and validates the canonical Phase 3.149 response envelope. It does not connect the adapter to Listener Studio or Supabase.

## Compatibility correction
A contract mismatch was found: the Phase 3.148 adapter emitted action fields nested under `payload`, while the Phase 3.171 SQL RPC accepts action fields at the top level (for example, `name`, `description`, and `is_public`). The adapter now flattens the validated action payload into the versioned envelope. It does not include `user_id` or `owner_id`.

## Tests
- Flat request envelope for all six actions.
- Create omits playlist_id and expected_revision.
- Existing-playlist operations include playlist_id and positive expected_revision.
- Acknowledgement envelope and server-generated create playlist ID validation.
- Conflict envelope and snapshot validation.
- Active account binding and ephemeral access-token forwarding.
- Exactly one transport call; network uncertainty propagates without retry or fallback.
- Invalid operation payloads, account switches, mismatched responses, and malformed revisions fail closed.

## Explicitly not implemented
- No IndexedDB queue mutation, browser integration, retry scheduler, or service worker.
- No direct Listener Studio writer replacement.
- No Supabase endpoint invocation, production database access, migration, RPC, grant, RLS change, feature flag, dual write, or cutover.
- No manual browser, mobile, accessibility, or screen-reader validation.

## Release decision
**Production: NO-GO.** The flat envelope is compatible with the disposable SQL request shape by contract and adapter unit tests. The deployed production RPC does not exist or has not been verified. A transport adapter must not be activated until live read-only schema verification, approved server deployment, and separate explicit cutover authorization.
