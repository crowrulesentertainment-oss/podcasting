# Phase 2.54 — Shared Account and Listening Experience

## Scope
This phase consolidates the site-wide account shell and audio player across the existing platform destinations. Changes are limited to the `podcasting-2027` branch.

## Delivered
- The shared app shell now replaces any page-specific player dock with one consistent player structure, or injects it when a page has no dock.
- The shared player is available on standard pages using the app shell and supports play/pause, seeking, 15-second rewind, 30-second skip, playback status, and a direct Listener Studio link.
- Public episode playback events from Discover and Listener Studio use the same player event contract: `cr:play-public-episode`.
- Playback URLs remain in page memory only. They are not written to localStorage or sessionStorage.
- The shared navigation includes Challenges and preserves the current page as the safe `next` destination for header Sign In and Join Free links.
- Shared auth state exposes a consistent document-root `data-authenticated` and `data-account-state` value.
- Responsive player styles were added to the shared shell.
- Service-worker cache version advanced to `crowrules-podcasting-shell-v4` to refresh shared shell assets.

## Boundaries and security
- Existing Supabase Auth, RLS, Edge Function playback authorization and feature-specific permissions are unchanged.
- The player only accepts HTTPS playback URLs from the existing playback authorization flow.
- Signed playback URLs are never persisted.
- Full-page navigation still reloads the document and ends the active audio session. Uninterrupted audio across page loads is not claimed; that requires a future single-document navigation architecture.
- No production database, storage, auth, RLS, Edge Function or feature-flag changes were made.

## Verification
- Static inspection confirms the core homepage, Discover, Listener Studio, Creator Studio, Guest Lounge, Community, Challenges, Rankings, login and signup pages load the shared app shell.
- The shared shell standardizes the dock on pages that already contained one and injects it on pages that did not.
- PWA cache name is `crowrules-podcasting-shell-v4`.
- GitHub Actions at commit `e9dd823b8df1901345bd56b25ced84c9ac363bb8`: Draft PostgreSQL integration tests and Creator Studio browser tests were in progress; Podcasting Candidate Validation was pending at inspection time.
- Static review is not a substitute for browser/device playback testing.

## Next validation gates
- Confirm the shared dock and control behavior in desktop and mobile browsers.
- Verify catalog playback and Listener Studio queue handoff in a real browser.
- Verify sign-in return routing for direct navigation and OAuth callback flows.
- Resolve all candidate CI results before production approval.
