# Phase 1.3 — Discover experience

## Delivered

- `discover.html` is the searchable public podcast directory.
- `assets/js/discover.js` loads published shows only, offers client-side title/description/host/category search, dynamic category filters, featured picks, and sort choices.
- `podcast.html?id=<show-uuid>` is the show detail route. It fetches one published show and its published episodes from the existing public catalog.
- `episode.html?id=<episode-uuid>` is the episode detail route. It loads only a published row from `podcast_public_episodes` and separately confirms its parent show is published.
- `assets/js/podcast-detail.js` and `assets/js/episode-detail.js` render the detail experiences using DOM text nodes, safe HTTPS image handling, and explicit field projections.
- Directly playable public audio and direct video files are connected to the shared player. YouTube/Vimeo watch pages are rendered as external watch links rather than incorrectly passed to an HTML media element.
- The homepage hero, shared navigation, and episode cards now link to the full Discover experience and detail routes.
- `assets/css/discover.css` provides responsive directory, category, featured, show, and episode detail styling.

## Verified live catalog snapshot

Read-only inspection of project `cevylpnoexugwgygvtgu` found:

- 4 published shows.
- 2 published/featured shows.
- 24 published episodes with a publication timestamp.
- 3 current published show categories: Talk & Commentary, Entertainment, and True Crime.
- Anonymous SELECT privileges on `podcasts` and the existing `podcast_public_episodes` view.

Counts can change as creators publish or unpublish content; the site always loads the current public catalog rather than hardcoding these values.

## Access and media safeguards

- Every show query includes `status = 'published'`.
- Every episode query includes `status = 'published'` and a non-null `published_at`.
- Episode detail additionally checks that its parent show remains published.
- The existing `podcast_public_episodes` view is `security_invoker=true`; premium media URLs are suppressed by the existing view definition. The client does not query private creator tables or bypass missing media URLs.
- No creator email, owner-only records, unpublished shows, unpublished episodes, or signed private media URLs are requested.
- YouTube and Vimeo watch-page URLs are treated as external destinations, not media-stream URLs. Only HTTPS media URLs with recognized file extensions are handed to the shared audio/video player.
- No database tables, rows, views, policies, grants, Storage settings, or Edge Functions were modified.

## Routes

- `discover.html` — public directory.
- `podcast.html?id=<uuid>` — published show detail.
- `episode.html?id=<uuid>` — published episode detail.

## Validation and activation

The files and route references were checked on `main`, and the live catalog counts/anonymous SELECT privileges were re-verified. A browser E2E run was not available in this environment; do not treat this milestone as browser-test certified. The root countdown `index.html` remains unchanged (blob SHA `61c56d6c2d310e24cc3c85e4811038c7b70df760`). Production activation remains a separate approval.
