# Phase 2.41 — Installable PWA and Privacy-Safe Offline Shell

**Status:** Implemented; dedicated PWA browser checks added and awaiting candidate CI.
**Branch:** `podcasting-2027`
**Production impact:** None. Static frontend files only.

## Included

- Web app manifest with CrowRules Podcasting identity, standalone display, theme colors, start URL, and SVG app icon.
- Install-app button shown only when the browser emits `beforeinstallprompt`.
- Service worker registered on HTTPS deployments, scoped relative to the static site root (including project-site paths).
- Cached offline page, manifest, icon, and core visual CSS.
- Runtime cache for same-origin static assets.
- Network-first navigation with a clear offline fallback.
- Private workspaces and account pages are never stored as HTML in the service-worker cache.
- Supabase REST and Edge Function requests are excluded; requests carrying Authorization headers are excluded; external origins are not intercepted.
- Private workspace pages are marked `noindex,nofollow`.

## Limitations

- Offline mode is a connection fallback, not offline podcast playback or offline account editing.
- Supabase data, signed audio URLs, guest messages, creator drafts, and admin results are never cached.
- Browser support controls whether the install prompt appears; unsupported browsers can still use the responsive website.
- The PWA is committed to the candidate branch and is not activated on the production site until the site branch is separately approved and deployed.

## Validation

The dedicated Playwright check verifies the manifest, icon, offline page, install surface, and service-worker exclusions. Candidate CI result is recorded after the run completes.
