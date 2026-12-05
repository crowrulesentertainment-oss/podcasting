# Phase 2.41 — Installable PWA and Privacy-Safe Offline Shell

**Status:** PASS — PWA browser checks passed in the 86-test desktop/mobile suite, and all four jobs in candidate run #47554144937 passed on December 5, 2026.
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

The dedicated Playwright check verifies the manifest, icon, offline page, install surface, private-page noindex metadata, and service-worker exclusions. The full suite passed with 86 desktop/mobile tests. [Candidate validation run #47554144937](https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47554144937) passed all four jobs: disposable PostgreSQL integration/rollback, PostgreSQL 17 catalog migration/rollback, isolated PostgREST HTTP authorization, and desktop/mobile browser tests.
