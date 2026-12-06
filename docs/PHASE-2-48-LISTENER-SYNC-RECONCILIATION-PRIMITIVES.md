# Phase 2.48 — Listener Sync Reconciliation Primitives

**Branch:** `podcasting-2027`  
**Status:** Implemented as isolated, unit-tested pure helpers; not connected to Supabase writes or the Listener Studio UI.  
**Production impact:** None.

## Scope

This phase adds deterministic, non-destructive reconciliation primitives for the approved first sync scope: saved episode membership and ordered queue membership.

- Local IDs remain first in a first-link union; remote rows are appended without duplicates.
- Remote queue rows are ordered by numeric `position`, with timestamp fallback for ties or missing positions.
- Only episode IDs present in the currently loaded eligible public/free catalog survive reconciliation.
- Queue row construction uses the caller-supplied authenticated user ID and contiguous zero-based positions.
- Account-specific local-storage keys are distinct; the anonymous key remains backward-compatible.

## Explicit exclusions

- No Supabase calls, writes, migrations, grants, RLS changes, or Edge Function changes.
- No playlist or playlist-item synchronization.
- No writes to `cr_listener_history_652` and no qualified-play, completion, or ranking metric changes.
- No audio URL selection or persistence.
- No UI opt-in is exposed until account-switch, sign-out, offline, and owner-isolation tests are in place.

## Verification

Unit tests cover local-first union, duplicate removal, catalog eligibility filtering, stable queue ordering, owner-scoped queue payload construction, and account-key separation. These tests validate pure reconciliation logic only; they do not establish live Data API/RLS behavior.
