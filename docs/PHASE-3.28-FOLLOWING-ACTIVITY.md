# Phase 3.28 — Listener Community Connections & Following Activity

## Delivered
- Added a Following Activity section to Listener Studio.
- Reads up to 40 newest published episodes from podcast IDs in the authenticated listener's existing follow list.
- Shows the followed show, episode title, publication date, category, optional description, and links to the show and episode.

## Scope and privacy
- The query is constrained to the current user's follow IDs and published, dated episodes.
- This is a private personalized feed, not a public social feed. It does not expose listening history, follows, or private profile data to other members.
- Uses existing `cr_podcast_follows_65`, `podcast_public_episodes`, and published podcast records. No schema, RLS, grants, migrations, or production changes.

## Verification
- Added Deno regression assertions for feed placement, follow-ID scoping, published-only filtering, and styling.
- Existing CI workflow retains browser module checks and disposable PostgreSQL integration.
