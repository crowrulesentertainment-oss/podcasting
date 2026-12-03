# CrowRules Podcasting 2027 — Phase 1 Foundation Audit

**Repository:** `crowrulesentertainment-oss/podcasting`  
**Working branch:** `podcasting-2027`  
**Audit date:** 2026-12-03  
**Supabase project:** `cevylpnoexugwgygvtgu` (`crowrulesentertainment`)  
**Scope:** Read-only inspection of Git history/current branch and Supabase metadata/advisors. No production database, Storage, Auth, or RLS changes were made.

## 1. Executive summary

The branch began as a clean-rebuild landing-page state. The root `index.html` remains intentionally preserved as the transition/launch page. Phase 1.5 has since added a shared application shell, centralized public Supabase configuration, a single Supabase JS v2 browser client, session-aware navigation, sign-in/signup/password recovery pages, a persistent audio-player UI foundation, and page shells for discovery, Creator Studio, Listener Studio, Guest Lounge, challenges, and restricted administration.

The immediate parent commit `dbd28be003eedcfcfa57d2b756f2d66a4d3fc771` preserves a substantial prior implementation in Git history: 213 tracked paths, including 38 HTML pages, 52 JavaScript files, 6 CSS files, 76 Supabase migration files, GitHub Actions workflows, and a `media-worker` area. The parent commit also contains `README.md` and `REBUILD-PLAN.md`. This is recoverable history, not proof that every prior feature is production-ready.

**Decision:** Continue the 2027 rebuild on `podcasting-2027`, preserve the current landing page, and selectively inspect/reuse prior implementation where it passes review. Do not wholesale restore the previous tree or re-run its migrations.

## 2. Current branch findings

- Root `index.html` remains the existing cinematic black/crimson/gold transition page with real-world raven imagery and a December 7, 2026 countdown; it was not modified during Phase 1.5.
- New application pages live alongside the transition page: `discover.html`, `login.html`, `signup.html`, `reset-password.html`, `creator-studio.html`, `listener-studio.html`, `guest-lounge.html`, `challenges.html`, and `admin.html`.
- Shared browser modules are in `assets/js/`; shared shell styling is in `assets/css/shell.css`.
- The previous landing page's references to `assets/js/product-launch-badge.js` and `assets/js/transitions.js` remain to be reconciled separately.
- The page states that accounts, shows, and episodes are being preserved. Supabase inspection confirms that the connected project is active and contains existing podcast tables and media buckets; user-facing continuity still needs end-to-end verification before making guarantees about every account or asset.
- Branch protection is not enabled on `podcasting-2027` (observed during branch inspection).

## 2A. Phase 1.5 implementation status

The following frontend foundation has been committed on `podcasting-2027`:

- `assets/js/config.js`: centralized browser-safe Supabase URL and publishable key.
- `assets/js/supabase-client.js`: shared Supabase JS v2 client with persistent sessions and token refresh.
- `assets/js/auth-session.js`: session-aware navigation and sign-out.
- `assets/js/auth-form.js` and `assets/js/reset-password.js`: sign-in, account creation, recovery request, and password update flows.
- `assets/js/app-shell.js`: shared responsive navigation and footer.
- `assets/js/audio-player.js`: player UI foundation. It does not resolve private media or claim premium playback support.
- `assets/css/shell.css`: shared application layout and auth styling.
- Page shells for Discover, Creator Studio, Listener Studio, Guest Lounge, Challenges, Admin, Login, Signup, and password recovery.

No production database, Auth configuration, Storage bucket, Edge Function, or RLS policy was changed. The existing root `index.html` remains untouched.

**Known implementation boundary:** these pages are not yet connected to live podcast catalog or creator/listener data. Admin is deliberately non-operational until its server-enforced authorization path is validated. Private/premium audio and guest recordings remain unwired. Phase 1.6 completed the targeted access-contract audit and found security blockers; see [Phase 1.6 Security Gate](PHASE-1.6-SECURITY-GATE.md). Live catalog integration is held until those backend issues are reviewed and corrected. Phase 1.7 has now mapped the historical frontend, creator tools, listener activity, Groups, rankings, RSS Edge Functions, private playback, and media worker; see [Phase 1.7 Compatibility Map](PHASE-1.7-COMPATIBILITY-MAP.md). The legacy modules depend on a global `window.crSupabase`, while the new shell currently uses an ES module client, so an explicit shared-client adapter/refactor is required before reuse. Phase 1.8 drafted an un-applied public catalog hardening migration, rollback, and verification script under `supabase/drafts/`. Phase 1.9 now exposes the single Supabase client as `window.crSupabase` for legacy compatibility and connects Discover to explicit public show/episode projections. The page invokes the existing playback Edge Function rather than exposing audio URLs. That deployed function still needs an `is_active` and `access_level = 'free'` check before playback is considered fully hardened; a patch note is in `supabase/drafts/`. No production SQL or Edge Function deployment was made.

## 3. Recoverable prior implementation

The parent commit includes these page areas: home, discover, rankings, community, groups, live, creator, distribution, library, playlists, show/episode details, member/auth pages, notifications, moderation, safety, and a large documentary/festival production suite.

It also includes shared catalog/creator/listening/rankings/social CSS and JavaScript, GitHub Actions quality workflows, a `media-worker` directory, and 76 SQL migration files.

Prior `REBUILD-PLAN.md` describes a clean rebuild that preserves Supabase Auth, database records, Storage objects, Edge Functions, and RLS; avoids destructive schema edits; uses only the publishable/anon key in browser code; and requires table/column/grant/RLS inspection before wiring writes. Those are retained as guardrails for this branch.

**Reuse policy:** Review relevant source files and migrations individually. Do not assume all 76 migrations are unapplied or safe to replay. Do not restore deprecated/duplicated application modules just because they exist in history.

## 4. Supabase project inventory

The linked project was found and reports:

- Project name: `crowrulesentertainment`
- Project ref: `cevylpnoexugwgygvtgu`
- Region: `us-west-2`
- Status: `ACTIVE_HEALTHY`
- PostgreSQL: major version 17 (reported version 17.11.0.011)
- Applied migration history: 1,736 entries; latest version observed: `20261203203040`. This is distinct from the 76 migration files found in the previous repository tree; never infer that repository files are safe to replay.

Read-only database metadata inspection returned:

- 1,383 tables in the `public` schema.
- RLS enabled on all 1,383 public tables; none of those public tables reported RLS disabled.
- 2,845 policies in `public`.
- Existing podcast-related tables include (among others) `shows`, `podcasts`, `podcast_episodes`, `creators`, `members`, `podcasting_profiles`, `podcast_rankings`, `podcast_ranking_chart_history`, `podcast_user_library`, `podcast_user_queue`, `podcast_user_recently_played`, `podcast_saved_episodes`, `podcast_playlists`, `podcast_playlist_items`, `cr_podcast_episodes`, `cr_podcast_feeds_64`, `cr_podcast_distribution_64`, and `cr_podcast_profiles_v5`.
- Existing Storage buckets include `podcast-audio` (private), `podcast-artwork` (public), `crowrules-podcast-studio` (private), `podcast-premium` (private), `cr-podcast-media` (private), `cr-podcast-artwork` (public), `cr-podcast-delivery` (public), `podcast-live-recordings` (private), `guest-lounge-private` (private), `podcast-guest-recordings` (private), `podcast-group-media` (private), `podcasting` (public), `podcast-member-media` (public), and `crowrules-podcast-published` (public).

The project is shared by multiple CrowRules products. New podcast features must use the existing ownership boundaries and must not assume every object in `public` belongs to Podcasting.

### Important limitations

- A full verbose table listing timed out; a compact catalog query was used instead.
- This audit does not yet document every podcast table's columns, constraints, grants, triggers, policies, or dependencies.
- Storage bucket existence and public/private flags were verified; object-level policies and upload/download behavior were not exhaustively tested.
- Auth provider configuration and Edge Function deployment state were not changed or fully audited here.
- No row data was modified.

## 5. Supabase advisor snapshot

The Supabase advisors were read without applying remediations.

### Security findings (project-wide)

- 91 tables with RLS enabled but no policies (INFO; includes non-public/private schemas and may be intentional for inaccessible internal tables).
- 9 security-definer views (ERROR).
- 37 security-definer functions executable by `anon` (WARN).
- 72 security-definer functions executable by `authenticated` (WARN).

These are project-wide counts, not findings attributed automatically to the Podcasting feature set. The security-definer views and callable functions require targeted review before any new frontend integration relies on them.

### Performance findings (project-wide)

- 1,289 foreign keys without covering indexes (INFO).
- 174 auth/RLS initialization-plan findings (WARN).
- 1,447 unused-index findings (INFO).
- 429 multiple-permissive-policy findings (WARN).
- 7 duplicate-index findings (WARN).
- Auth DB connection allocation is configured as an absolute limit (INFO).

These counts span the shared CrowRules project. Do not mass-apply index or policy changes. First isolate findings affecting the podcast tables and real query paths.

### Health

The health advisor returned no findings in this snapshot.

Targeted inspection of the canonical podcast tables found the expected public/owner/creator policy split. The private helper functions used by creator/admin policies are SECURITY DEFINER functions with fixed search paths and execute grants limited to `authenticated` (and postgres ownership) in the inspected definitions. Their downstream helper dependencies still need review.

Targeted Storage inspection found a potentially over-broad `podcast_audio_public_read` SELECT policy on the `podcast-audio` bucket. The bucket is marked private, but the policy grants anon/authenticated SELECT for all objects in that bucket without checking the linked episode's published state or access level. Review before drafts or premium assets are stored there; no policy change was made.

## 6. Recommended application architecture

Keep the requested multi-page HTML/CSS/JavaScript architecture, but centralize shared behavior:

- `assets/css/tokens.css`: color, typography, spacing, surfaces, motion.
- `assets/css/layout.css`: shared shell, responsive navigation, cards, grids.
- `assets/css/components.css`: buttons, forms, badges, dialogs, audio controls.
- `assets/js/config.js`: public project URL and publishable key only.
- `assets/js/supabase-client.js`: one shared browser client.
- `assets/js/auth.js`: session, sign-in, sign-out, recovery.
- `assets/js/data/`: focused data-access modules for catalog, listening, creator, community, and admin.
- `assets/js/player/`: persistent player shell, queue, progress, playback state.
- `assets/js/pages/`: page-specific entry points.
- `assets/js/theme.js`: theme selection and seasonal override.
- `assets/js/security.js`: shared authorization-aware UI helpers (never a substitute for RLS).

Use one shared client and explicit page modules; avoid duplicate GoTrue clients and repeated inline Supabase setup.

### Visual system

- Primary: near-black / charcoal.
- Accent: crimson.
- Secondary: metallic silver.
- Highlight: restrained cinematic gold.
- Photography: real ravens, real recording environments, and real Pacific Northwest scenery.
- Avoid repeating one raven asset on every page; use a curated image set with clear focal points and page-specific scenes.
- Respect reduced-motion preferences, contrast, keyboard navigation, and responsive layouts.

## 7. Feature-to-existing-system mapping (initial)

| Experience | Existing starting points | Audit / implementation requirement |
|---|---|---|
| Public catalog | `shows`, `podcasts`, `podcast_episodes`, `creators` | Confirm canonical source of truth and publication status fields |
| Listener library | `podcast_user_library`, `podcast_user_queue`, `podcast_user_recently_played`, `podcast_saved_episodes` | Verify per-user ownership, playback persistence, and policies |
| Playlists | `podcast_playlists`, `podcast_playlist_items` | Distinguish from `cr_playlists` / `cr_playlist_items` channel playout |
| Rankings | `podcast_rankings`, `podcast_ranking_chart_history`, analytics tables | Define trusted time-window metrics; don't infer rankings from lifetime counters |
| Creator Studio | `creators`, `podcasting_profiles`, show/episode tables | Verify owner mapping, upload workflow, draft/publish states |
| RSS / distribution | `cr_podcast_feeds_64`, `cr_podcast_distribution_64` and prior worker code | Verify feed generator, stable GUIDs, enclosure URLs, redirects, job execution |
| Groups / community | existing Groups/community tables and pages in parent history | Reuse current Groups system; avoid a second parallel community model |
| Guest Lounge | `guest-lounge-private`, `podcast-guest-recordings`, prior guest-related tables/pages | Review private object access and consent/booking lifecycle |
| Challenges / badges | badge definitions, member achievements, prior challenge pages/migrations | Extend existing achievements; verify challenge tables before adding any |
| Admin | existing admin schemas/tables, moderation and audit tables | Preserve admin role model; never rely on client-side role flags |

This is a discovery map, not permission to wire every table directly from the browser.

## 8. Security and deployment guardrails

1. Preserve existing Supabase Auth users, sessions, profiles, records, Storage objects, Edge Functions, and RLS.
2. Never place service-role or secret keys in GitHub Pages, browser JavaScript, source maps, or public config.
3. Use the publishable key in the browser; enforce authorization in RLS and trusted server-side functions.
4. For every table used by a page, inspect columns, grants, RLS policies, ownership predicates, and related views/functions.
5. Treat views as potentially bypassing RLS unless they are explicitly secured (for PostgreSQL 15+, prefer `security_invoker = true` where appropriate).
6. Do not add/rename/drop/truncate production tables as part of frontend foundation.
7. Do not replay historical migrations without checking `supabase_migrations.schema_migrations` and migration dependencies.
8. Keep private audio, guest recordings, drafts, and premium media in private buckets with signed/authorized access.
9. Do not trust user-editable metadata for authorization.
10. Validate uploads, file types, size limits, media processing, RSS XML, and external URLs server-side.
11. Do not activate paid services or paid monetization infrastructure without an explicit cost review.
12. Test public and authenticated behavior separately, including negative authorization cases.

## 9. Phase 1 completion checklist

- [x] Locate repository and confirm target branch.
- [x] Inspect current branch tree and landing page.
- [x] Inspect parent commit and identify recoverable implementation.
- [x] Confirm Supabase project identity, region, status, and PostgreSQL version.
- [x] Inventory core podcast tables, public RLS coverage, policy count, and Storage bucket names/visibility.
- [x] Capture project-wide Supabase security, performance, and health advisor summaries.
- [x] Record architecture and reuse guardrails.
- [x] Complete targeted column/RLS policy audit for the canonical public catalog, creator, listener-library, playlist, and rankings tables (see [Targeted Schema & Storage Security Contracts](PHASE-1-SECURITY-CONTRACTS.md)).
- [x] Inspect targeted Storage policies for audio, artwork, and guest recordings; follow-up bucket reviews remain open (see [Targeted Schema & Storage Security Contracts](PHASE-1-SECURITY-CONTRACTS.md)).
- [ ] Verify Auth settings and the deployed Edge Functions/workers used by podcasting.
- [ ] Resolve the current landing page's missing local script references.
- [x] Establish initial cinematic CSS tokens, base styles, reusable components, and design-system documentation.
- [ ] Implement and browser-test the shared multi-page shell after the remaining access contracts are documented.

## 10. Next development step

Complete the targeted schema/security contract for the canonical public catalog and creator tables, then build the shared static frontend shell and design tokens. Keep this branch's coming-soon page as a fallback until the replacement homepage passes responsive, accessibility, and browser smoke tests.

**No production Supabase schema, Auth, Storage, or RLS changes were made during this Phase 1 audit.**


## 11. Phase 1 files committed to this branch

- `README.md` — rebuild principles and platform scope.
- `docs/PHASE-1-AUDIT.md` — this repository/backend audit.
- `docs/PHASE-1-SECURITY-CONTRACTS.md` — targeted schema, RLS, and Storage access contracts.
- `docs/DESIGN-SYSTEM.md` — visual direction, component conventions, accessibility, and stylesheet loading.
- `assets/css/tokens.css` — brand colors, typography, spacing, surfaces, radii, shadows, and motion tokens.
- `assets/css/base.css` — reset, typography, accessibility, responsive container, and reduced-motion defaults.
- `assets/css/components.css` — reusable navigation, cinematic hero, cards, buttons, badges, panels, forms, and player dock.

These are foundation assets only. The existing coming-soon `index.html` remains untouched, and no production backend behavior was changed.
