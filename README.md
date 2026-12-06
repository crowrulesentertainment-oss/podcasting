# CrowRules Podcasting 2027

A cinematic, creator-first podcast platform built with multi-page HTML, CSS, and JavaScript and the existing CrowRules Entertainment Supabase project.

## Current branch

- Branch: `podcasting-2027`
- Current state: Full user-facing candidate experience implemented across Discover, Listener Studio, Guest Lounge, Challenges, Community, Rankings, Authentication, and read-only Admin; PWA shell added; Phase 2.70 candidate validation passed on commit `d1a003292608860a5837daf0ae9698c1e78860f9`; Phase 2.74 adds a candidate-only live-presence ownership guard and disposable regression, with CI pending; production activation remains a separate, unapproved step
- Backend: existing CrowRules Supabase project `cevylpnoexugwgygvtgu`
- Design direction: photorealistic ravens, real-world scenery, cinematic black, crimson, silver, and gold
- Root `index.html` is the primary CrowRules Podcasting homepage, with catalog discovery, free episodes, listener and creator pathways, and the shared global navigation.

## Non-negotiable rebuild rules

- Preserve existing Supabase Auth users, database records, Storage objects, Edge Functions, and RLS policies.
- Do not perform production schema changes as part of frontend-only work.
- Do not replay historical migrations without checking migration history and dependencies.
- Never expose service-role or secret keys in browser code.
- Use one shared Supabase browser client and one centralized public configuration module.
- Reuse existing Groups, badges, creator, catalog, listening, RSS, and admin systems after their access contracts are verified.
- Keep paid infrastructure and monetization inactive until separately reviewed and approved.

## Connected site areas

- [All site areas](universe.html) — central directory linking discovery, listening, creator tools, guests, community, rankings, challenges, account workspaces, help and contact.
- [About](about.html), [How it works](how-it-works.html), [Creator resources](creator-resources.html), [Help center](help.html), and [Contact](contact.html) — public information pages connected through the shared navigation and footer.
- All pages share `assets/js/app-shell.js` for navigation, account-aware links, PWA installation and footer. The service worker precaches the public information pages and core platform destinations.

## Phase 2.78 uninterrupted playback navigation

- [Uninterrupted playback across navigation](docs/PHASE-2-78-UNINTERRUPTED-PLAYBACK.md) — same-document navigation preserves the shared media element, active playback and queue while navigating eligible internal pages; auth-sensitive routes retain normal navigation. Candidate-only; verify latest CI before validation.

## Phase 2.77 live Supabase catalog and media playback

- [Live Supabase catalog and media integration](docs/PHASE-2-77-LIVE-SUPABASE-CATALOG-MEDIA.md) — pulls current public show/episode metadata, adds Supabase-backed Watch actions for YouTube episodes, and routes audio through the existing playback Edge Function. Candidate-only; production untouched; CI pending.

## Phase 2.76 sitewide navigation and media player

- [Sitewide navigation and audio/video player](docs/PHASE-2-76-SITEWIDE-NAVIGATION-MEDIA-PLAYER.md) — shared Watch & Listen navigation, responsive sitewide media dock, audio/video playback controls, queue and browser regression coverage. Candidate-only; CI pending.

## Phase 2.74 live-presence session ownership hardening

- [Candidate hardening report](docs/PHASE-2-74-LIVE-PRESENCE-HARDENING.md) — both live-presence function overloads now preserve the existing authenticated owner on session-ID conflicts. Disposable regression covers cross-account takeover and legitimate owner refresh. Anonymous guest-to-guest identity still requires a separate signed session credential design.
- Candidate SQL draft: `supabase/drafts/20261206_phase_2_74_live_presence_session_ownership.sql`; test: `tests/postgres/phase-2-74-live-presence-ownership.sql`.

## Phase 2.73 public RPC and view security review

- [SECURITY DEFINER and view review](docs/PHASE-2-73-SECURITY-DEFINER-REVIEW.md) — live read-only inspection identified public analytics RPCs requiring an access decision, a reviewer leaderboard privacy-contract mismatch, a live-presence session ownership gap, and public media metadata that should be minimized. No production changes made.

## Phase 2.72 read-only production readiness audit

- [Read-only Supabase production audit](docs/PHASE-2-72-READ-ONLY-PRODUCTION-AUDIT.md) — project baseline, Podcasting table RLS inventory, security/performance advisor findings, Data API exposure change, and production activation gates. No production settings or data were changed.

## Phase 2.70 candidate validation

- [Candidate validation report](docs/PHASE-2-70-CANDIDATE-VALIDATION.md) — records the successful desktop/mobile browser suite (114 passed), disposable PostgreSQL integration and rollback, PostgreSQL 17 migration rollback, and isolated PostgREST HTTP authorization checks.
- This result validates the candidate in isolated test environments; it does not assert that production configuration matches or authorize production changes.
- Phase 2.71 is limited to production-readiness documentation and read-only preflight planning unless separately approved.

## Phase 2.59 browser CI stabilization

- [Browser CI stabilization](docs/PHASE-2-59-BROWSER-CI-STABILIZATION.md) — repairs deterministic Listener Studio, permission-boundary, PWA, shared-navigation and audio-player regression fixtures/assertions.
- Browser tests remain the release gate; check the current GitHub Actions run results before declaring the candidate validated.

## Phase 2.58 authenticated account lifecycle

- [Account lifecycle verification](docs/PHASE-2-58-AUTHENTICATED-ACCOUNT-LIFECYCLE.md) — isolated registration, session persistence, sign-out, private workspace gating and password-recovery error coverage.
- New browser suite: `tests/e2e/auth-lifecycle.spec.js`.
- Retains disposable Phase 2.28 invitation acceptance, cancellation, expiry and revocation regressions.

## Phase 2.57 cross-account isolation

- [Cross-account isolation](docs/PHASE-2-57-CROSS-ACCOUNT-ISOLATION.md) — disposable two-user RLS regression for saved episodes and queue, plus existing guest/team authorization gates.
- New PostgreSQL test: `tests/postgres/phase-2-57-listener-isolation.sql`.

## Phase 2.56 permission boundary testing

- [Permission boundary testing](docs/PHASE-2-56-PERMISSION-BOUNDARY-TESTING.md) — signed-out community, challenge, guest and creator access coverage.
- New Playwright suite: `tests/e2e/permission-boundaries.spec.js`.

## Phase 2.55 platform workflow browser validation

- [Platform workflow browser validation](docs/PHASE-2-55-PLATFORM-WORKFLOW-BROWSER-VALIDATION.md) — shared shell, audio dock, directory navigation and browser regression coverage.
- New Playwright suite: `tests/e2e/shared-platform.spec.js`.

## Phase 2.54 shared account and listening experience

- [Shared account and listening experience](docs/PHASE-2-54-SHARED-ACCOUNT-LISTENING-EXPERIENCE.md) — consistent site-wide player, auth return routing, navigation and verification boundaries.

- The shared app shell now provides one consistent player dock on every standard platform page, with play/pause, seek, 15-second rewind, 30-second skip and a direct Listener Studio link. Playback URLs are memory-only and are not written to browser storage.
- Global sign-in and join links preserve the current page as a safe return destination; shared account state is exposed on the document root for consistent page-level behavior.
- Navigation now includes Challenges, and Listener Studio remains directly reachable from the shared player.
- Full-page navigation still reloads the document and therefore ends the current audio session; uninterrupted playback across page loads requires a future single-document navigation architecture and is not claimed in this phase.

## Phase 2.53 connected platform directory

- [Connected platform directory and site-wide navigation](docs/PHASE-2-53-CONNECTED-PLATFORM-DIRECTORY.md) — unified navigation, public information pages, complete platform directory, PWA precache updates and verification limits.

## Phase 1 documentation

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
- [Phase 2.4 Server Draft Persistence](docs/PHASE-2.4-SERVER-DRAFT-PERSISTENCE.md) — private per-user draft storage design, narrow RPC contract, optimistic concurrency, and unapplied migration/rollback/verification SQL.
- [Phase 2.5 Remote Draft Integration](docs/PHASE-2.5-REMOTE-DRAFT-INTEGRATION.md) — feature-gated RPC client, remote draft controls, browser-local recovery, and activation prerequisites.
- [Phase 2.6 Controlled Migration Testing](docs/PHASE-2.6-CONTROLLED-MIGRATION-TESTING.md) — isolated-environment requirements, read-only preflight checks, role matrix, payload validation, concurrency, and activation gates.
- [Phase 2.7 Migration Hardening](docs/PHASE-2-7-MIGRATION-HARDENING.md) — version-safe inserts, episode-row locking, private-table RLS, RPC ACL verification, and browser-local recovery.\n- [Phase 2.8 Regression Harness](docs/PHASE-2-8-REGRESSION-HARNESS.md) — rollback-only SQL regression tests, two-session concurrency procedure, Creator Studio browser checklist, and production activation gate.
- [Phase 2.13 Production Schema Compatibility](docs/PHASE-2-13-PRODUCTION-SCHEMA-COMPATIBILITY.md) — read-only production schema/helper audit and production-shaped PostgreSQL test fixtures.
- [Phase 2.12 PostgreSQL Integration Testing](docs/PHASE-2-12-POSTGRES-INTEGRATION-TESTING.md) — disposable PostgreSQL 16 migration, ACL/RLS, role, two-session concurrency, and rollback validation.
- [Phase 2.11 Remote Draft Browser Validation](docs/PHASE-2-11-REMOTE-DRAFT-BROWSER-VALIDATION.md) — mocked remote RPC tests for versioned saves, recovery choices, conflict refresh, and deletion failure.
- [Phase 2.10 Creator Studio Browser Tests](docs/PHASE-2-10-CREATOR-STUDIO-BROWSER-TESTS.md) — isolated Playwright coverage for sign-in gating, editor preview, local draft save/reload/discard, validation, accessibility, and mobile layout.
- [Phase 2.9 Draft Recovery Polish](docs/PHASE-2-9-DRAFT-RECOVERY-POLISH.md) — explicit browser/server recovery choices, conflict recovery guidance, accessible status announcements, and responsive recovery UI.
- [Design system](docs/DESIGN-SYSTEM.md) — cinematic visual direction, CSS conventions, typography, photography, and accessibility.
- [Phase 2.38 PostgREST HTTP authorization](docs/PHASE-2-38-ISOLATED-POSTGREST-HTTP-AUTHORIZATION.md) — disposable HTTP role switching, safe catalog projection, sensitive-column denial, and creator row isolation; candidate CI passed.
- [Phase 2.39 Listener Studio](docs/PHASE-2-39-LISTENER-STUDIO.md) — local-first saved library, playlists, queue, history, playback speed, sleep timer, automatic queue advancement, and secure Edge Function playback boundary.
- [Phase 2.40 Site experience integration](docs/PHASE-2-40-SITE-EXPERIENCE-INTEGRATION.md) — Guest Lounge, Challenges, Community, Rankings, Admin, Discover filters, and authentication workflows.
- [Phase 2.41 PWA and offline shell](docs/PHASE-2-41-PWA-OFFLINE-SHELL.md) — installable manifest, install prompt, offline fallback, and cache rules that exclude private pages and Supabase data.
- [Phase 2.42 RSS distribution and playback security](docs/PHASE-2-42-RSS-DISTRIBUTION-PLAYBACK-SECURITY.md) — deployed RSS/playback audit, safe free-episode filters, and enclosure endpoint integration draft.
- [Phase 2.43 Local page and asset integrity](docs/PHASE-2-43-LOCAL-ASSET-INTEGRITY.md) — removes stale root-page scripts and checks every local HTML link and asset reference in CI.\n- [Phase 2.44 Social authentication](docs/PHASE-2-44-SOCIAL-AUTHENTICATION.md) — Discord, Twitch, Google, and Microsoft OAuth on login/signup, safe redirects, and provider configuration/release gates.\n- [Phase 2.45 Account identity security](docs/PHASE-2-45-ACCOUNT-IDENTITY-SECURITY.md) — connected sign-in methods, safe identity removal, and corrected Supabase auto-linking guidance.\n- [Phase 2.46 Guest Lounge owner authorization](docs/PHASE-2-46-GUEST-LOUNGE-OWNER-AUTHORIZATION.md) — server-enforced guest profile publication, invitation transitions, recording-room readiness, and disposable regression/rollback.
- [Phase 2.47 — Listener Account Sync Readiness & Data Ownership Contract](docs/PHASE-2-47-LISTENER-ACCOUNT-SYNC-READINESS.md) — read-only audit of existing listener tables, ownership RLS, uniqueness constraints, and opt-in sync safety gates.
- [Listener Studio](listener-studio.html) — local-first saved library, playlists, queue, recently played history, free catalog discovery, playback speed, and sleep timer; state is browser-specific and is not account-synced.
- [Community](community.html) — public Podcasting circles, membership, and text discussions.
- [Rankings](rankings.html) — server-calculated public listener, qualified-play, and reviewer boards.

## Phase 1.5 — shared application shell

- `assets/js/config.js` — centralized Supabase URL and publishable key only.
- `assets/js/supabase-client.js` — shared Supabase JS v2 browser client.
- `assets/js/auth-session.js` — shared session-aware navigation and sign-out.
- `assets/js/auth-form.js` — sign-in, signup, and password-reset request flows.
- `assets/js/reset-password.js` — password update after a valid recovery link.
- `assets/js/app-shell.js` — shared navigation, footer, and responsive menu.
- `assets/js/audio-player.js` — persistent player UI foundation; private playback resolution is intentionally not wired.
- `assets/css/shell.css` — shared page and auth layout.
- Pages: `discover.html`, `community.html`, `rankings.html`, `login.html`, `signup.html`, `reset-password.html`, `auth-callback.html`, `account-security.html`, `creator-studio.html`, `listener-studio.html`, `guest-lounge.html`, `challenges.html`, `team-invitation.html`, and `admin.html`.

The candidate site now includes live safe Discover filtering, a local-first Listener Studio, authenticated guest applications/invitations/recording preparation/host messages, server-calculated community challenges, public Podcasting community circles and discussions, public listener/reviewer rankings, safe auth redirects and recovery, and a server-authorized read-only Admin dashboard. The shared audio dock uses the existing playback Edge Function; the Listener Studio never selects private audio URLs. A PWA manifest, install prompt, and offline fallback are included; the service worker does not cache private page HTML, Supabase API responses, or requests carrying Authorization headers. Phase 1.6 security blockers remain unresolved in production, and Phase 1.8's catalog hardening migration remains a draft. Creator publishing/remote draft activation, Storage uploads, admin mutations, and public RSS distribution controls remain gated until their security and ownership contracts are approved. No production schema, Auth, RLS, Storage, Edge Function, or feature-flag changes were made by this branch work.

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

## Creator Studio browser tests

Install Node.js 22 or later, then run:

```sh
npm install
npx playwright install chromium
npm run test:e2e
```

The tests serve the static site on loopback and mock the Supabase browser SDK, authentication, and creator data. They do not connect to production Supabase or write member records. Playwright reports are written to `playwright-report/` and test artifacts to `test-results/`.

## Local development

The frontend is intended to remain deployable as a static multi-page site. Load `assets/css/base.css`, `assets/css/components.css`, and `assets/css/shell.css` on the new application pages. Load `assets/js/config.js` before module entry points. Only a Supabase publishable key may be used in browser code; never commit privileged secrets.
- [Phase 2.14 — Draft RPC Security Hardening](docs/PHASE-2-14-DRAFT-RPC-SECURITY-HARDENING.md)
- [Phase 2.15 — Supabase JWT Claim-Context Compatibility](docs/PHASE-2-15-SUPABASE-JWT-CLAIM-CONTEXT.md)
- [Phase 2.16 — Episode Draft Chapter Payload Validation](docs/PHASE-2-16-CHAPTER-PAYLOAD-VALIDATION.md)
- [Phase 2.17 — Episode Draft Payload Contract Alignment](docs/PHASE-2-17-DRAFT-PAYLOAD-CONTRACT.md)
- [Phase 2.18 — Episode Draft Integrity & Recovery](docs/PHASE-2-18-DRAFT-INTEGRITY-RECOVERY.md)
- [Phase 2.19 — Guided Draft Comparison & Safe Rebase](docs/PHASE-2-19-GUIDED-DRAFT-REBASE.md)
- [Phase 2.20 — Draft Version History & Restore Points](docs/PHASE-2-20-DRAFT-VERSION-HISTORY.md)
- [Phase 2.21 — Shared Editorial Reviews & Approval Workflow](docs/PHASE-2-21-EDITORIAL-REVIEW-WORKFLOW.md)
- [Phase 2.22 — Assigned Production Workspaces & Revision Coordination](docs/PHASE-2-22-ASSIGNED-PRODUCTION-WORKSPACES.md)

- [Phase 2.23 — Production Calendar & Deadline Management](docs/PHASE-2-23-PRODUCTION-CALENDAR.md)

- [Phase 2.24 — Team Communication Center](docs/PHASE-2-24-TEAM-COMMUNICATION-CENTER.md)
- [Phase 2.25 — Team Activity, @Mentions & Notification Preferences](docs/PHASE-2-25-TEAM-ACTIVITY-MENTIONS-PREFERENCES.md)
- [Phase 2.26 — Team Roles & Workspace Administration](docs/PHASE-2-26-TEAM-ROLES-WORKSPACE-ADMIN.md)
- [Phase 2.27 — Role-Based Permission Enforcement](docs/PHASE-2-27-ROLE-BASED-PERMISSION-ENFORCEMENT.md)
- [Phase 2.28 — Team Invitations & Membership Lifecycle](docs/PHASE-2-28-TEAM-INVITATIONS-MEMBERSHIP-LIFECYCLE.md)
- [Phase 2.29 — Workspace Audit Dashboard & Access Reviews](docs/PHASE-2-29-WORKSPACE-AUDIT-ACCESS-REVIEWS.md)
- [Phase 2.30 — Team Workspace Activation Readiness & Production Safety](docs/PHASE-2-30-TEAM-WORKSPACE-ACTIVATION-READINESS.md)
- [Phase 2.31 — Isolated Candidate Deployment Simulation & Complete Team Workflow Testing](docs/PHASE-2-31-ISOLATED-CANDIDATE-TEAM-WORKFLOW-TESTING.md)
- [Phase 2.32 — Production Readiness Assessment & Controlled Activation Planning](docs/PHASE-2-32-PRODUCTION-READINESS-ASSESSMENT.md)
- [Phase 2.33 — Production Supabase Security Inventory & Compatibility Audit](docs/PHASE-2-33-PRODUCTION-SUPABASE-SECURITY-INVENTORY.md)

- [Phase 2.34 — Existing Application Dependency Mapping & Security Remediation Design](docs/PHASE-2-34-APPLICATION-DEPENDENCY-MAP-SECURITY-REMEDIATION-DESIGN.md)

- [Phase 2.35 — Candidate Security Remediation Test Matrix & Disposable Database Compatibility Harness](docs/PHASE-2-35-CANDIDATE-SECURITY-REMEDIATION-TEST-MATRIX.md)
- [Phase 2.36 — Candidate Public Catalog Grants & Episode Visibility](docs/PHASE-2-36-CANDIDATE-PUBLIC-CATALOG-GRANTS-EPISODE-VISIBILITY.md)
- [Phase 2.37 — Candidate Catalog Migration & Rollback](docs/PHASE-2-37-CANDIDATE-CATALOG-MIGRATION-ROLLBACK.md)

- [Phase 2.38 — Isolated PostgREST HTTP Authorization](docs/PHASE-2-38-ISOLATED-POSTGREST-HTTP-AUTHORIZATION.md)
