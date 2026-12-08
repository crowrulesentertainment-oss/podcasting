# Phase 3.125 — Synthetic Episode Playlist Database Engine

**Status: synthetic transaction fixture added; hosted production remains untouched.**

## Scope

This phase implements a disposable PostgreSQL model for Listener Studio's episode playlists. It is intentionally independent of the earlier show-collection fixture and uses episode UUIDs as playlist membership keys.

## Synthetic schema

- `shows` and `episodes` provide a minimal synthetic catalog.
- `playlists` stores owner, name, description, visibility, revision, and soft-delete timestamp.
- `playlist_items` stores unique episode membership and ordered position. Position uniqueness is deferred so a complete reorder can update atomically.
- `operations` stores the canonical request/response for owner-scoped idempotent replay.
- All owner-owned tables have RLS. The auth helper lives only in `phase3125_auth`; shared `auth.uid()` is never replaced.

## Transaction operations

The SECURITY INVOKER fixture RPC supports:
- Add/remove an episode.
- Full-list atomic reorder.
- Playlist metadata update.
- Soft delete.

Each operation locks the playlist row, checks the expected revision, validates owner and payload, and advances the revision exactly once. Replays with the same owner, operation ID, and exact request return the original response. Reuse with a different request is rejected. A stale revision returns a conflict snapshot without applying the mutation.

The fixture limits membership to 500 items and rejects unpublished episodes. These are synthetic contract choices and require product/schema review before any production adoption.

## Verification coverage

The SQL fixture exercises:
- Two synthetic owners and private playlist isolation.
- Add, reorder, exact replay, and stale revision conflict.
- Incomplete reorder rejection.
- Draft episode rejection.
- Cross-owner mutation denial.
- Rollback after all assertions.

The Deno test verifies fixture boundaries and contract coverage. GitHub Actions runs against a disposable PostgreSQL 17 service. No real account data, Supabase credentials, production tables, or hosted database are involved.

## Explicit limitations

- Playlist creation is still a separately designed queue dependency; this fixture assumes an existing playlist UUID.
- The fixture is not a migration and does not establish the live production schema.
- It does not change the Listener Studio browser client or feature flags.
- No production schema, RPC, grants, RLS, policies, Edge Functions, secrets, or settings were changed.
- No hosted Supabase project or paid resource was provisioned.
- Production activation requires separate review and explicit approval.
