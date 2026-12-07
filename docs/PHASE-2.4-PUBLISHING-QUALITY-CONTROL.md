# Phase 2.4 — Episode Publishing Preparation & Quality Control

## Implemented
- Added a Publishing Quality Control section to authenticated Creator Studio.
- Reviews unpublished episodes in the latest Creator Studio episode query (up to 100 episodes across the creator's managed shows).
- Reports required checks for episode title, description, show notes, HTTPS audio source, positive recorded duration, secure episode/show artwork, and a published parent show.
- Reviews release planning: a scheduled episode must have a valid future scheduled_at value; unscheduled drafts receive a recommendation to add a release date.
- Checks linked Creator Studio media processing status, audio asset type/MIME metadata, and positive file size where a private owner-scoped media record is visible.
- Checks whether the parent show has an HTTPS RSS URL and whether the episode has a slug or episode number.
- Separates required issues from recommendations and shows episode-level review cards and overall counts.
- Allows the creator to copy a plain-text quality report using the browser clipboard.

## Data and permissions
- Uses existing creator-authorized `podcast_creators`, `podcasts`, and `podcast_episodes` reads.
- Uses existing owner-scoped `cr_creator_media_assets_62` records already loaded for the authenticated user.
- No new tables, RPCs, functions, triggers, or policies are introduced.

## Important behavior and limitations
- The report is advisory and does not grant publishing approval.
- It does not modify episode metadata, status, release date, RSS feeds, or media assets.
- It does not publish, schedule, reschedule, delete, or upload anything.
- An HTTPS audio URL is a metadata check only; this phase does not download or inspect the complete media file, verify codecs/bitrate, or measure duration from audio bytes.
- Recorded duration and file size are checked for plausible presence, not independently measured.
- Episode candidates come from the existing latest-100 episode query; older episodes beyond that query are not included.
- Clipboard use depends on browser permissions.
- Browser E2E, creator-account authorization, and mobile layout testing remain pending.

## Production safeguards
- No production schema, rows, grants, RLS, Storage objects, Edge Functions, feeds, publishing state, or deployment settings were changed.
- Root countdown `index.html` remains unchanged.
