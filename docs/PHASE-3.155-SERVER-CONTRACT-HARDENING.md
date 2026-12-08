# Phase 3.155 — Playlist Server Contract Hardening

This phase extends the disposable PostgreSQL 17 fixture to verify contract edges that are easy to miss in sequential happy-path tests.

## Added checks
- Exact delete-operation replay after tombstoning returns the original acknowledgement.
- A new delayed write after deletion is rejected with the playlist-deleted SQLSTATE.
- A second authenticated owner may independently use the same operation UUID; idempotency keys are scoped by owner.
- Identical metadata updates, empty reorders, and reorders matching current membership do not increment revision.
- Accepted no-op operations still persist idempotency acknowledgements for safe replay.
- Reorder leaves contiguous zero-based positions and exact membership.

## Validation boundary
The workflow runs only against a disposable PostgreSQL 17 service with synthetic identities and records. This does not deploy or modify hosted Supabase and does not establish production schema/RLS parity. Production Listener Studio remains disconnected and disabled for this prototype.
