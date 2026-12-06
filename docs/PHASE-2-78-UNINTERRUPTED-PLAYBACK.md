# Phase 2.78 — Uninterrupted playback across navigation

## Goal
Keep the active audio/video media element, queue, playback position, and player event listeners alive while users move between CrowRules Podcasting pages.

## Implementation
- Added a same-document navigation layer for eligible same-origin .html links.
- Fetches the destination document, replaces only its main content, synchronizes title/description/theme metadata and stylesheets, and re-runs destination page modules.
- Leaves the shared media dock and its media elements mounted in the original document. The active playback session and in-memory queue therefore survive internal page transitions and browser back/forward navigation.
- Keeps authentication callback, password reset, sign-in, signup, invitation acceptance, offline page, external links, downloads, modified clicks, and non-HTML navigation on normal browser navigation paths.
- Adds cr:page:before and cr:page:after lifecycle events for future page modules.
- Falls back to normal navigation if fetching or parsing fails.
- Does not persist private media URLs or playback credentials in browser storage.

## Boundaries
- Browser navigation to an external site, a hard refresh, closing the tab, or a full document navigation ends the current media session.
- The video embed continues in its existing iframe during same-document navigation; leaving the application is still a document change.
- Destination page modules are imported with a navigation-specific URL so their initialization runs for each visit. Shared shell and player modules are intentionally not reinitialized.
- This is candidate frontend behavior only. No Supabase production settings, schema, RLS, Edge Functions, secrets, or data were changed.

## Verification
- Added Playwright coverage for media dock node identity, active playback state, and back navigation.
- CI must be checked on the latest branch commit before declaring the candidate validated.
