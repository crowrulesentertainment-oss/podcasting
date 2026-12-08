# Phase 3.162 — Listener Studio Adapter Integration Readiness

**Decision: adapter boundary hardened and tested; production remains NO-GO.**

## Work completed

The pure adapter in `prototypes/episode-playlist-sync-boundary.js` now requires the expected owner UUID associated with the queued operation. Immediately before transport, it obtains the current Supabase session and verifies that the authenticated user still matches that owner. A switched account is blocked before the transport callback runs.

The adapter continues to:
- Build the canonical `episode-playlist-sync/v1` envelope for all six actions.
- Omit client owner/user IDs from operation payloads.
- Omit playlist ID and expected revision on create.
- Require positive expected revision for existing playlist operations.
- Pass the access token ephemerally to the injected transport only.
- Validate canonical acknowledgement IDs and conflict snapshots.
- Call transport exactly once; transport uncertainty is propagated, with no retry and no legacy-writer fallback.

## Six-action mapping

| Existing Listener Studio action | Protocol action | Required payload |
|---|---|---|
| Create private playlist | `playlist.create` | name, description, is_public=false |
| Edit metadata / visibility | `playlist.update` | name, description, is_public |
| Add episode | `episode.add` | episode_id |
| Remove episode | `episode.remove` | episode_id |
| Reorder | `episode.reorder` | complete ordered_episode_ids |
| Delete | `playlist.delete` | empty object |

## Tests

The Deno contract suite verifies all six envelopes, server-generated create ID handoff, playlist ID matching, positive revision behavior, account-switch blocking, missing-session rejection, token exclusion from persisted operation shape, conflict snapshot validation, and single-call/no-fallback transport uncertainty.

It also checks the current Listener Studio source still contains the legacy direct PostgREST write paths and does not import or call the new adapter. This is intentional: the new adapter remains disconnected, so no production cutover has happened.

## Limitations and release gate

- No actual Supabase RPC endpoint exists in production.
- The injected transport is not a production HTTP/RPC implementation.
- No manual browser, multi-tab, accessibility, or hosted staging test was performed.
- Phase 3.160 remains a disposable PostgreSQL prototype; real production episode eligibility and collaborator behavior still need mapping.
- Production RLS/grants and PostgREST exposed schemas still require fresh verification.

**Production decision: NO-GO.** No Listener Studio production source, HTML, CSS, feature flag, hosted Supabase schema, RPC, grants, RLS, or data was changed. The legacy direct-write implementation remains the sole production writer.
