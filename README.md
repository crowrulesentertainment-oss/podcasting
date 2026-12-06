# CrowRules Podcasting 2027

A cinematic, creator-first podcast platform built with multi-page HTML, CSS, and JavaScript and the existing CrowRules Entertainment Supabase project.

## Current branch

- Branch: `main` (canonical development branch)
- Current state: Phase 1 cinematic rebuild blueprint and shared visual foundation merged into `main`; continue all development directly on `main`
- Backend: existing CrowRules Supabase project `cevylpnoexugwgygvtgu`
- Design direction: hybrid cinematic Pacific Northwest + premium broadcasting; authentic raven photography paired with the silver/crimson raven emblem
- Existing root `index.html` remains untouched as the current transition/launch page

## Non-negotiable rebuild rules

- Preserve existing Supabase Auth users, database records, Storage objects, Edge Functions, and RLS policies.
- Do not perform production schema changes as part of frontend-only work.
- Do not replay historical migrations without checking migration history and dependencies.
- Never expose service-role or secret keys in browser code.
- Use one shared Supabase browser client and one centralized public configuration module.
- Reuse existing Groups, badges, creator, catalog, listening, RSS, and admin systems after their access contracts are verified.
- Keep paid infrastructure and monetization inactive until separately reviewed and approved.

## Phase 1 documentation

- [Cinematic rebuild blueprint](docs/CINEMATIC-REBUILD-BLUEPRINT.md) — finalized creative direction, complete site architecture, Supabase preservation contract, countdown protection, delivery sequence, and Phase 1 acceptance criteria.

- [Foundation audit](docs/PHASE-1-AUDIT.md) — branch history, Supabase inventory, advisor snapshot, and remaining work.
- [Schema and Storage security contracts](docs/PHASE-1-SECURITY-CONTRACTS.md) — existing podcast tables, RLS behavior, Storage policies, and integration cautions.
- [Phase 1.6 security gate](docs/PHASE-1.6-SECURITY-GATE.md) — newly verified anonymous column exposure, public episode policy gap, Storage policy mismatch, and remediation sequence.
- [Phase 1.7 compatibility map](docs/PHASE-1.7-COMPATIBILITY-MAP.md) — legacy browser, creator, listener, Groups, rankings, RSS, playback, and media-worker dependencies plus a compatibility-preserving hardening plan.
- [Phase 1.8 migration design](docs/PHASE-1.8-MIGRATION-DESIGN.md) — un-applied public catalog hardening SQL, rollback, verification checks, and pre-application gates.
- [Phase 1.9 frontend integration](docs/PHASE-1.9-FRONTEND-INTEGRATION.md) — shared Supabase client bridge, live safe Discover catalog, and playback integration status.
- [Phase 2.0 Creator Studio](docs/PHASE-2.0-CREATOR-STUDIO.md) — authenticated read-only show, episode, and private media-processing workspace.
- [Phase 2.1 Episode Readiness](docs/PHASE-2.1-EPISODE-READINESS.md) — episode publishing checklist and owner-scoped private media details.
- [Phase 2.2 Episode Details](docs/PHASE-2.2-EPISODE-DETAILS.md) — expandable episode details, show notes, transcripts, tags, chapters, and production timeline.
- [Phase 2.3 Draft Editor](docs/PHASE-2.3-DRAFT-EDITOR.md) — browser-local episode drafts, live listener preview, validation, and database write-safety audit.
- [Design system](docs/DESIGN-SYSTEM.md) — cinematic visual direction, CSS conventions, typography, photography, and accessibility.

## Phase 1.5 — shared application shell

- `assets/js/config.js` — centralized Supabase URL and publishable key only.
- `assets/js/supabase-client.js` — shared Supabase JS v2 browser client.
- `assets/js/auth-session.js` — shared session-aware navigation and sign-out.
- `assets/js/auth-form.js` — sign-in, signup, and password-reset request flows.
- `assets/js/reset-password.js` — password update after a valid recovery link.
- `assets/js/app-shell.js` — shared navigation, footer, and responsive menu.
- `assets/js/audio-player.js` — persistent player UI foundation; private playback resolution is intentionally not wired.
- `assets/css/shell.css` — shared page and auth layout.
- Pages: `discover.html`, `login.html`, `signup.html`, `reset-password.html`, `creator-studio.html`, `listener-studio.html`, `guest-lounge.html`, `challenges.html`, and `admin.html`.

The new pages are foundations, not a claim that all catalog, creator, guest, challenge, or admin functions are live. Phase 1.6 found backend security blockers in anonymous grants, public episode filtering, and a legacy podcast-audio Storage policy. Phase 1.8 now includes a draft migration, rollback, and verification SQL under `supabase/drafts/`; none has been applied. Discover now uses explicit public field projections and the shared client bridge. Creator/listener writes remain disconnected; the proposed grant migration and Edge Function hardening are still unapplied. The audio dock accepts an explicitly supplied public HTTPS episode URL only; it does not resolve private or premium audio.

## Phase 1 visual foundation

- `assets/css/tokens.css` — finalized CrowRules color, typography, spacing, surface, radius, shadow, and motion tokens.
- `assets/css/base.css` — accessible reset, typography, responsive container, focus states, and reduced-motion defaults.
- `assets/css/components.css` — reusable cinematic hero, cards, buttons, badges, panels, forms, and player-dock styling.
- `assets/css/shell.css` — responsive shared header, navigation, footer, and player-safe page layout.

These files establish the new visual system. They do not replace the protected root countdown page or activate the future homepage.

## Initial CSS foundation

- `assets/css/tokens.css` — colors, typography, spacing, surfaces, radii, shadows, and motion tokens.
- `assets/css/base.css` — reset, typography, accessibility, responsive container, and reduced-motion defaults.
- `assets/css/components.css` — reusable navigation, cinematic hero, cards, buttons, badges, panels, forms, and player dock.

## Planned experience

- Public discovery and podcast directory
- Creator Studio and episode publishing
- Free hosting and automatic RSS feeds
- Listener Studio and persistent player
- Guest Lounge
- Existing Groups and community
- Seasonal challenges and achievements
- Rankings and analytics
- Administration and platform operations

## Local development

The frontend is intended to remain deployable as a static multi-page site. Load `assets/css/base.css`, `assets/css/components.css`, and `assets/css/shell.css` on the new application pages. Load `assets/js/config.js` before module entry points. Only a Supabase publishable key may be used in browser code; never commit privileged secrets.

## Phase 1.2 — shared application shell and public catalog bridge

- `assets/js/config.js` stores only the project's public Supabase URL and publishable key. No service-role or secret key is present.
- `assets/js/supabase-client.js` creates one browser client using pinned `@supabase/supabase-js@2.120.0` and persistent PKCE auth sessions.
- `assets/js/app-shell.js` mounts the same responsive navigation and footer on pages with `data-site-header` / `data-site-footer` placeholders. Signed-out users see sign-in/join links; signed-in users see their account email, Creator Studio, and sign-out.
- `assets/js/audio-player.js` provides a shared audio/video dock, playback controls, seek, speed, next/previous, and a session-scoped queue snapshot. Cross-page navigation restores the selected episode and position but requires a user gesture to resume playback; it does not autoplay.
- `assets/js/home-catalog.js` reads public episode metadata from `podcast_public_episodes` and public show metadata from `podcasts`. It selects explicit fields only, renders text with DOM text nodes, and offers playback only when the existing public view returns an HTTPS media URL.
- `login.html` and `signup.html` provide email/password entry points through existing Supabase Auth.

### Verified backend contract (read-only inspection)

Project `cevylpnoexugwgygvtgu` is `ACTIVE_HEALTHY`. `podcasts` has a public SELECT policy limited to `status = 'published'`. `podcast_episodes` has a public SELECT policy requiring a published episode and published parent show. `podcast_public_episodes` is an existing `security_invoker=true` view with anon/authenticated SELECT privileges; its definition nulls audio/video URLs for premium access levels. Creator workspace tables `cr_creator_projects_61` and `cr_creator_episodes_61` have owner-only policies.

No database objects, rows, grants, policies, or storage settings were modified. The separate public member-profile view was not connected because its view options do not show `security_invoker=true`. Existing project security-advisor findings remain outside this milestone and require separate review.

### Scope notes

The player queue is session-scoped and survives full-page navigation by restoring state, but browser autoplay restrictions mean playback must be resumed by a user click after navigation. Premium media URLs are not exposed by the public episode view and are not bypassed. Auth UI uses only the public publishable key.
