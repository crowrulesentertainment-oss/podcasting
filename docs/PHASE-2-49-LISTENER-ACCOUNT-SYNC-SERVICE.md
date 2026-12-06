# Phase 2.49 — Authenticated Listener Sync Service

**Branch:** `podcasting-2027`  
**Status:** Service implemented with mocked unit coverage; not wired into the Listener Studio page.  
**Production impact:** No production database or account data was changed.

## Implemented

- Explicit `optedIn` argument; opt-out exits before even reading the auth session.
- Reads only owner-filtered saved episode and queue rows through the shared Supabase client.
- Rechecks the current session before writes and between the two table mutations; account changes abort subsequent work.
- Merges local-first membership with remote rows and filters all IDs through the current eligible public/free catalog.
- Uses existing uniqueness constraints for idempotent saved membership and queue upserts.
- Rebuilds contiguous queue positions from the reconciled order.
- Does not touch playlists, playlist items, listening history, rankings, audio URLs, schema, RLS, or Edge Functions.

## Safety note

The service is intentionally not yet connected to Listener Studio. The page must add an explicit per-account opt-in, account-scoped storage and sign-out/account-switch handling before calling this module. The helper tests use a mocked Supabase client; they do not prove production Data API grants or RLS behavior. A disposable PostgREST two-user isolation test remains a release gate.
