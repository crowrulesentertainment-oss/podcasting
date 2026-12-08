# Phase 3.154 — Playlist Sync Protocol Fuzzing & Compatibility Verification

The browser boundary adapter now validates the canonical response protocol rather than accepting partial lookalikes.

## Changes
- Require protocol `episode-playlist-sync/v1` on operation and response.
- Acknowledgements require exact canonical fields, positive revision, UUID playlist ID, and matching playlist ID for existing-playlist actions.
- Conflict responses require exact envelope and snapshot fields; validate snapshot identity, metadata bounds, unique UUID membership, and 500-item maximum.
- Reject unknown response keys and malformed revisions.
- Deterministic adversarial corpus covers invalid UUIDs, unsafe revisions, payload sizes/keys, duplicate reorder IDs, and malformed response envelopes.
- All six actions are checked against the shared protocol; uncertain transport still propagates after one attempt.

## Validation boundary
Deno tests validate the browser adapter against the Phase 3.149 contract and synthetic response fixtures. This is not a live Supabase RPC test and does not establish production schema/RLS parity. Production Listener Studio and Supabase remain untouched.
