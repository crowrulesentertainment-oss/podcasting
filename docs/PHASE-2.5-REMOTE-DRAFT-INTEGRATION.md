# Phase 2.5 — Creator Studio Remote Draft Integration

**Status:** Client integration committed; remote mode disabled by default.
**Branch:** `podcasting-2027`
**Live Supabase migration:** not applied; RPC calls are not enabled in production.

## What changed

- Added `assets/js/episode-draft-api.js`, a small client wrapper for the three Phase 2.4 RPCs.
- Integrated remote load, save, and discard into Creator Studio.
- Kept the browser-local draft copy as a fallback.
- Added optimistic-version handling and a clear save-conflict message.
- Added a feature flag to `assets/js/config.js`: `enableRemoteEpisodeDrafts: false`.
- Kept all remote calls behind the explicit boolean flag. With the committed default, the editor remains browser-local and does not call any draft RPC.
- Kept the RPC payload allowlist limited to title, description, show notes, transcript, tags, and chapters.

## Activation prerequisites

Do not change the flag to true until the Phase 2.4 migration has been reviewed, applied in a controlled environment, and verified. The RPCs must exist with the exact signatures in the SQL draft. Test creator, manager, non-member, anonymous, and admin-only sessions using real JWTs. Confirm save/reload/discard, stale episode timestamp rejection, concurrent version conflict, and local fallback.

## Important behavior

Remote mode still saves a local recovery copy before attempting the RPC. A failed remote save does not erase that local copy. The server draft is separate from `podcast_episodes`; this client does not publish, schedule, change status, change media, or update monetization fields.

No Supabase production schema, RLS, grants, triggers, functions, Auth, Storage, or data were changed in this phase. No browser-based end-to-end verification has been performed.

## Next: Phase 2.6 — Controlled Migration Test & Activation Gate

Prepare a disposable Supabase test project, apply the Phase 2.4 migration there, run the role and concurrency matrix, and document the results. Production activation remains a separate approval.
