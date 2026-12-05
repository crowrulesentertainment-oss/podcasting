# Phase 2.42 — RSS Distribution and Playback Security Contract

**Status:** Candidate hardening draft committed; unit security contracts and all four candidate CI jobs passed on December 5, 2026. Production deployment remains NO-GO.
**Branch:** `podcasting-2027`
**Production impact:** None. Read-only inspection of deployed Edge Functions and schema only; no production changes.

## Verified production state

- `podcast-rss-feed-64` is active at version 74, public endpoint (`verify_jwt=false`).
- `podcast-rss-enclosure` is active at version 4, public GET/HEAD endpoint (`verify_jwt=false`).
- `podcast-rss-chapters` is active at version 3.
- `podcast-episode-playback` is active at version 5, manually authenticates users for private derivatives.
- `podcast-publish-request` is active at version 72 and verifies the signed-in caller owns the candidate creator episode before queueing a publish job.
- Production schema confirms `podcast_episodes.is_published`, `is_active`, and `access_level` are non-null columns.

## Issues identified in deployed source

1. RSS feed v74 filters episodes only by `status='published'`; it does not filter `is_published=true`, `is_active=true`, or `access_level='free'`.
2. RSS feed v74 places the database `audio_url` directly in the enclosure. It does not use the separately deployed enclosure endpoint that validates free/public visibility and private media ownership.
3. Playback v5 filters by `status='published'` and `is_published=true`, but omits `is_active=true` and `access_level='free'` in the database query. Its later conditional permits a null access level to continue. This is inconsistent with the required explicit public-free policy.
4. RSS v74 currently uses `author_name`, not `author_email`, in the iTunes author field. The separate database anon column exposure of `author_email` remains a production security issue from Phase 2.33; the current feed implementation itself does not need that column.

## Candidate changes

- Draft replacement sources are under `supabase/drafts/phase-2-42/`.
- RSS only includes published, explicitly published, active, free episodes.
- RSS enclosure links point to `podcast-rss-enclosure?episode_id=...`, which already validates the public episode gates and private media owner/derivative before delivery.
- The feed does not emit raw database audio URLs or author email.
- Playback applies the same four episode visibility predicates and requires HTTPS for direct public audio URLs.
- Private derivatives retain real-user token validation, show-manager ownership validation, completed-transcode validation, and signed URLs.
- Node unit tests statically protect the candidate Edge Function contracts.

## Important production gates

- These candidate Edge Function files are drafts only. Do not deploy them until the full function dependency set, current production schema, endpoint contracts, and external podcast-directory behavior have been reviewed.
- Existing production anonymous column grants and the broad private audio Storage read policy remain unresolved from Phase 2.33.
- The Phase 1.8 public catalog hardening migration remains unapplied.
- RSS feed endpoint caching, feed redirects, enclosure byte-range behavior, and podcast-directory compatibility need a disposable HTTP test harness before release.
- Production publishing and remote creator draft RPCs remain separate approvals.

## Validation

Run `npm run test:unit` for the candidate distribution contract tests. These tests passed in the latest candidate CI. The full candidate run #47555656974 also passed all four jobs, including 86 desktop/mobile browser tests, disposable PostgreSQL integration/rollback, catalog migration/rollback, and isolated PostgREST HTTP authorization. [View candidate run](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47555656974). The unit checks validate draft source invariants; they do not deploy or execute production Edge Functions.
