# Phase 2.77 — Live CrowRules Supabase catalog and media playback

**Status:** Candidate-branch frontend integration and browser regressions added; CI pending.  
**Supabase project:** `cevylpnoexugwgygvtgu` (`crowrulesentertainment`, ACTIVE_HEALTHY, PostgreSQL 17.11)  
**Production:** Read-only inspection only. No schema, data, Storage, Auth, RLS, Edge Function, or project settings changed.

## Live catalog inventory

Read-only aggregate queries against the connected CrowRules Entertainment Supabase project found:

- 4 published podcasts.
- 24 published, active, free episodes.
- 14 of those episodes have a direct `audio_url`.
- 20 have a YouTube-style `video_url`; one also has `youtube_video_id`.
- 0 of the 24 have a linked `media_asset_id`.
- The public free catalog tables `podcasts` and `podcast_episodes` both have RLS enabled.
- Anonymous column SELECT grants include the public episode metadata fields `video_url` and `youtube_video_id`.

These counts are a point-in-time inventory, not hardcoded website content.

## Candidate frontend integration

### Discover catalog

`assets/js/catalog.js` now requests the two additional public video metadata fields from `podcast_episodes`. It keeps the existing published-show and published + active + free episode filters, limited public field projection, and catalog UI.

Episodes with video metadata now render a Watch action alongside Listen. The Watch action dispatches the shared player event using the episode title, URL and artwork. It does not select private storage paths or creator-only media metadata.

### Shared player

`assets/js/audio-player.js` now recognizes:
- YouTube watch, short, embed and shorts/live URL forms from the allowed YouTube hostnames.
- Valid 11-character YouTube video IDs.
- Direct HTTPS video files with supported media extensions.

YouTube videos load through the privacy-enhanced `youtube-nocookie.com` embed host and use YouTube's own player controls. Direct HTTPS video files use the native browser video element. The existing audio controls and queue remain available for audio items.

The shell adds a dedicated iframe, styles the embedded video responsively, and preserves the iframe's hidden state when audio is playing. Service worker cache advanced to v7.

## Existing playback service

The connected project has an active `podcast-episode-playback` Edge Function (version 5, `verify_jwt=false`). The candidate catalog continues to call this function for Listen actions; it does not fetch `audio_url` directly into the browser. The function uses server-side credentials to check episode/show publication and media ownership, and validates a real user session before issuing a signed URL for private derivatives.

**Hardening note:** The live deployed function version should be reconciled with the stricter candidate draft. The deployed version inspected here does not explicitly filter `is_active=true` in its episode query and conditionally accepts a missing access level. The current Discover query filters active + free episodes, but server-side enforcement should be tightened in a separately reviewed and approved deployment. No such deployment was made in this phase.

## Browser regressions

- `tests/e2e/discover.spec.js` now verifies that Supabase-sourced YouTube metadata produces a Watch action and opens the shared privacy-enhanced video player.
- `tests/e2e/sitewide-media-shell.spec.js` verifies YouTube URL parsing and embed mode, alongside existing audio and direct-video behavior.

## Remaining scope

- The current live catalog's 24 free episodes are shown from Supabase, but only 14 have direct audio URLs. The other 10 are not counted as playable by the current public audio playback function from the inventory inspected here.
- No private video-asset signing or creator-only video playback was introduced. The video inventory is YouTube URLs, not private Supabase video derivatives.
- No production Supabase change or production activation was performed.

## Validation

The candidate branch's GitHub Actions browser and candidate-validation workflows must complete successfully before treating this integration as validated.
