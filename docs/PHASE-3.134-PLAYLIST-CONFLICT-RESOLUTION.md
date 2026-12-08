# Phase 3.134 — Episode playlist conflict resolution planning

## What changed
- Adds a pure conflict analyzer for local and latest-server episode-playlist snapshots.
- Reports divergent metadata, local-only/server-only memberships, unavailable local episodes, and server deletion.
- Adds four explicit choices: Keep Server, Keep This Device, Merge Memberships, and Cancel.
- Keep This Device plans metadata, membership, and reorder mutations against the latest server revision.
- Merge Memberships preserves server members and appends local-only members without silently dropping server changes.
- Every planned mutation receives a fresh operation ID and a sequential expected revision.
- Unavailable local episodes and server-deleted playlists block device-preserving resolutions.

## Important execution boundary
This module only creates a reviewable plan. It does not send requests, mutate IndexedDB, alter the existing sync queue, or write to Supabase. A future integration must show the plan to the user, obtain confirmation, re-fetch/verify the server revision immediately before execution, and stop if it changed. Each operation assumes one revision increment; this must be verified against the eventual server API before any adapter executes the plan.

## Verification
Synthetic Deno tests cover conflict analysis, all four choices, fresh IDs, sequential revisions, unavailable episodes, deletion, and account mismatch.

## Safety
No production Listener Studio wiring, Supabase schema, grants, policies, records, or activation changed. Manual browser validation remains outstanding.
