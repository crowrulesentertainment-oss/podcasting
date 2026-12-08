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

- [Phase 2.8 Editorial notifications](docs/PHASE-2.8-EDITORIAL-NOTIFICATIONS.md) — account-owned notification preferences and private editorial inbox; delivery remains disabled pending a server-side event and authorization design.

- [Phase 1.3 Discover experience](docs/PHASE-1.3-DISCOVER.md) — searchable published show directory, featured shows, categories, show/episode detail routes, and shared-player integration.
- [Phase 1.5 Community and Network](docs/PHASE-1.5-COMMUNITY-NETWORK.md) — searchable public listener directory, member profiles, follows, achievements, and private social notifications.
- [Phase 1.6 Community Circles](docs/PHASE-1.6-COMMUNITY-CIRCLES.md) — Podcasting-only circle discovery, public circle creation/joining, member discussions, replies, upcoming events, and RSVPs.
- [Phase 1.7 Activity Feed](docs/PHASE-1.7-ACTIVITY-FEED.md) — followed-show episode updates, circle activity, followed-member achievements, private notifications, and Realtime refreshes.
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

## Phase 1.2 — shared application shell and public catalog bridge

- `assets/js/config.js` — public Supabase URL and publishable key only.
- `assets/js/supabase-client.js` — one shared browser client, pinned Supabase JS v2.120.0.
- `assets/js/app-shell.js` — universal navigation, account-aware sign-in/join or signed-in account/sign-out actions, shared footer, and player mounting.
- `assets/js/audio-player.js` — audio/video dock, transport controls, seeking, speed, and session-scoped queue restoration across page navigation.
- `assets/js/home-catalog.js` — live homepage episode discovery using explicit public projections from verified public catalog objects.
- `assets/js/auth-page.js`, `login.html`, and `signup.html` — email/password sign-in and registration through existing Supabase Auth.
- `assets/css/shell.css` — responsive shared header, footer, account actions, and player dock.
- `assets/css/auth.css` — authentication page styling.

The shell is mounted on the future homepage, Creator Studio, and account pages. The homepage catalog reads `podcast_public_episodes` and `podcasts`; it does not query creator-private tables. The public episode view is configured with `security_invoker=true` and hides premium media URLs. The player restores its queue and position between full-page navigations, but browser autoplay restrictions require a user click to resume playback after navigation.

No database objects, rows, grants, RLS policies, views, or Storage settings were changed. The root countdown `index.html` remains protected and unchanged.


## Phase 3.200 — Real Browser Multi-Tab Ownership Validation

- Added a Playwright harness that runs the actual IndexedDB queue in Chromium, Firefox, and WebKit with two real pages sharing a browser context.
- Covers owner-partitioned records, reload persistence, competing cross-tab claims, cross-owner acknowledgement rejection, correct-owner acknowledgement, owner-scoped expired-claim recovery, and blocked IndexedDB behavior.
- Uses random disposable database names and synthetic account IDs; does not connect to Supabase or production Listener Studio.
- [Phase 3.200 browser validation documentation](docs/PHASE-3.200-REAL-BROWSER-MULTITAB-OWNERSHIP.md) describes scenarios and limitations.

## Phase 3.199 — Persistent Queue Storage Ownership Audit

- Claim completion mutations (`acknowledge`, `markUncertain`, `recordConflict`) now require and transactionally match the record owner ID.
- Expired-claim recovery now changes only records for the requesting owner.
- Added synthetic fake-IndexedDB coverage for A/B storage partitions, cross-owner mutation rejection, scoped recovery, and required owner parameters.
- Reran the earlier queue recovery, IndexedDB, reconciliation, and observability suites with explicit owner arguments.
- [Phase 3.199 documentation](docs/PHASE-3.199-PERSISTENT-QUEUE-OWNERSHIP-AUDIT.md) — findings, tests, and browser/production limits.

## Phase 3.198 — Account Isolation and Queue Ownership Audit

- Added a generation/owner check after asynchronous diagnostics reads so delayed results cannot be displayed after sign-out or account switching.
- Added six synthetic tests covering two-owner isolation, re-verification, stale reads, sign-out/sign-in, and fail-closed behavior.
- Production storage adapter partitioning and real cross-tab behavior remain unverified; this phase does not claim those protections are proven.
- [Phase 3.198 Account Isolation Audit](docs/PHASE-3.198-ACCOUNT-ISOLATION-AUDIT.md) — test scope, fix, limitations, and release gate.

## Phase 3.197 — Private Identity Factory

- Added `createAuthenticatedPlaylistQueueRuntime()` with closure-private identity binding; the application-facing facade does not expose the raw lifecycle or an arbitrary identity-binding method.
- Added nine synthetic regression tests. Auth callback payloads are ignored; only `auth.getUser()` establishes identity. Queue synchronization remains disabled by default.
- Application integration must use the composed factory only; standalone bridge/lifecycle prototypes remain test artifacts and must not be imported by application code.
- [Phase 3.197 Private Identity Factory](docs/PHASE-3.197-PRIVATE-IDENTITY-FACTORY.md) — implementation, test coverage, limitations, and release gate.

## Phase 3.196 — Private Identity Trust Boundary Design

- Identified that the lifecycle's public `bindVerifiedAccount({ userId, verified: true })` method is caller-forgeable; the boolean is an assertion, not authentication proof.
- Defined a composed, closure-private Auth bridge/lifecycle factory and regression requirements. Integration is blocked until implemented and tested; synchronization remains disabled.
- [Phase 3.196 Private Identity Trust Boundary](docs/PHASE-3.196-PRIVATE-IDENTITY-TRUST-BOUNDARY.md) — architecture, required tests, and release gate.

## Phase 3.182 — Queue Dashboard Accessibility & Interaction Hardening

- Improved keyboard focus visibility, dialog focus placement/restoration, live status semantics, and narrow-screen dialogs.
- Added automated Chromium keyboard and responsive interaction checks.
- [Phase 3.182 Accessibility & Interaction Hardening](docs/PHASE-3.182-QUEUE-DASHBOARD-ACCESSIBILITY.md) — test scope and limitations.

## Phase 3.181 — Standalone Queue Dashboard Interface

- Added [Queue Control Room](queue-control-room.html), an isolated responsive dashboard prototype with status summaries, searchable history, operation details, uncertain-outcome guardrails, and typed conflict-discard confirmation.
- Uses six synthetic in-memory records only. No production auth, Supabase, network transport, Listener Studio integration, or production queue is connected.
- [Phase 3.181 Queue Dashboard Interface](docs/PHASE-3.181-QUEUE-DASHBOARD-INTERFACE.md) — interface behavior, browser verification, and safety boundaries.

## Phase 3.180 — Queue Observability & Recovery Dashboard

- Added a privacy-minimized queue dashboard model with status counts, safe operation summaries, timestamps, and locked signed-out state.
- Added account-gated recovery actions requiring typed full-operation-ID confirmation; uncertain reconciliation remains dependent on an externally verified server result, and conflicts only support explicit dependent-operation discard.
- [Phase 3.180 Queue Observability & Recovery Dashboard](docs/PHASE-3.180-QUEUE-OBSERVABILITY-RECOVERY-DASHBOARD.md) — data minimization, guarded actions, tests, and production boundaries.

## Phase 3.179 — Queue Reconciliation & Conflict Resolution

- Added explicit uncertain-outcome reconciliation that requires the exact original operation ID and payload; unknown results remain paused, confirmed non-commits requeue unchanged, and confirmed commits require canonical server playlist identity and revision.
- Added explicit conflict handling: dependent operations remain blocked until the user/application deliberately discards them; no automatic rebase or revision rewriting.
- [Phase 3.179 Queue Reconciliation & Conflict Resolution](docs/PHASE-3.179-QUEUE-RECONCILIATION-CONFLICT-RESOLUTION.md) — caller trust contract, supported decisions, tests, and production boundaries.

## Phase 3.178 — Real-Browser IndexedDB Validation

- Added automated Chromium and Firefox coverage for queue persistence across reloads, competing-tab claim exclusivity, account isolation, and fail-closed browser storage denial.
- [Phase 3.178 Real-Browser Validation](docs/PHASE-3.178-REAL-BROWSER-VALIDATION.md) — test coverage, local execution, and explicit platform limitations.

## Phase 3.177 — Browser Integration Readiness

- Added a framework-independent account lifecycle gate for the offline queue, requiring verified Supabase Auth identity, isolating account switching, retaining queued data on logout, and exposing aggregate-only diagnostics.
- Synchronization remains disabled by default and requires a verified active account even when explicitly enabled in an isolated test.
- [Phase 3.177 Browser Integration Readiness](docs/PHASE-3.177-BROWSER-INTEGRATION-READINESS.md) — lifecycle, privacy, activation boundary, and remaining browser validation gates.

## Phase 3.176 — IndexedDB Persistence Adapter

- Added an isolated IndexedDB-backed atomic store for the Phase 3.175 queue, with persisted commits, cross-adapter transaction coordination, rollback on callback failure, and fail-closed handling of corrupt state. Browser storage errors propagate; there is no volatile fallback.
- [Phase 3.176 IndexedDB Persistence](docs/PHASE-3.176-INDEXEDDB-PERSISTENCE.md) — adapter contract, verification, and browser integration gates.

## Phase 3.175 — Offline Queue Recovery

- Added an isolated account-scoped playlist operation queue model with per-playlist ordering, expiring worker leases, explicit uncertain-outcome retry using the same operation ID, and conflict pauses. The memory store is test-only; no IndexedDB/browser integration or production activation is included.
- [Phase 3.175 Offline Queue Recovery](docs/PHASE-3.175-OFFLINE-QUEUE-RECOVERY.md) — queue state model, atomic store boundary, safety limits, and remaining integration gates.

## Phase 3.21 — Saved Episodes & Personal Collections

- Added account-scoped, device-local saved episode bookmarks, private notes, search/sorting, and quick play/remove/add-to-playlist actions. Existing playlists remain Supabase-backed and owner-scoped.
- No production schema or security changes; device-local bookmarks do not sync across devices.

## Phase 3.20 — Listener Studio Upgrade

- Listener Studio summarizes recent listening streaks, top shows, and categories from the latest 60 history entries, groups activity by date, and adds playlist search, sorting, and saved-episode counts.
- Reuses existing user-owned data and RLS; no schema or production changes.

## Phase 3.19 — Listener Preferences & Discovery Controls

- Listener Studio stores local category interests alongside existing device preferences. Discover prioritizes those interests, explains recommendation reasons, and supports session-only refresh rotation. No preference data is sent to Supabase.

## Phase 3.18 — Personalized Discovery

- Discover includes a "Picked for you" section informed by existing listener follows and listening history. It respects the Listener Studio personalization preference, excludes followed/recently heard shows, and uses existing network ranking only as a secondary signal.
- No database schema, RLS, ranking, listening-statistic, or production configuration changes.

## Phase 1.3 — Discover experience

- `discover.html` and `assets/js/discover.js` provide the searchable, category-filtered published show directory, featured shows, and sorting.
- `podcast.html?id=<uuid>` and `assets/js/podcast-detail.js` provide show detail and published episode lists.
- `episode.html?id=<uuid>` and `assets/js/episode-detail.js` provide published episode details and safe playback handoff to the shared player.
- `assets/css/discover.css` styles the directory and detail pages. The shared navigation and homepage point to Discover.
- Public data is loaded from `podcasts` and `podcast_public_episodes` only. Queries explicitly filter published records; premium media suppression remains enforced by the existing security-invoker view. Direct media files can use the shared player; video platform watch pages open externally.
- Read-only verification snapshot: 4 published shows, 2 featured shows, 24 published episodes, and 3 published categories. These counts are live data, not constants.
- No production database or security configuration was modified. The root countdown remains unchanged; browser E2E tests have not yet been run.

## Phase 1.4 — Listener Studio

- `listener-studio.html` provides the authenticated personal listening workspace.
- `assets/js/listener-studio.js` connects listener profiles, follows, history, playback progress, private playlists, and category-affinity recommendations to existing Supabase objects.
- `assets/css/listener-studio.css` styles the responsive listener dashboard.
- `assets/js/audio-player.js` emits playback progress events; `assets/js/app-shell.js` syncs the signed-in listener’s progress and history across application pages. Continue listening resumes at the saved position.
- `assets/js/podcast-detail.js` supports following/unfollowing a show. Existing `crp_podcast_rankings` data is read for optional network ranking context in recommendations; no ranking calculations are replaced.
- Existing RLS policies are reused. New playlists are created private; listener profiles are public only when the listener opts in. `verified_seconds` is never written from browser code.
- `crp_podcast_rankings` is an existing `security_invoker=true` view with anon/authenticated SELECT; its current four published-show rows report zero plays, completions, follows, and score, so no empty ranking badges are shown. `cr_podcast_verified_listening_totals` has an explicit deny-API policy and `cr_podcast_listens` is insert-only for browser roles; this phase does not bypass either boundary or modify verified ranking events.
- No production schema, policy, grant, Storage, or Edge Function changes were made. Browser end-to-end tests remain pending.

## Phase 1.5 — Community and Network

- `community.html` and `assets/js/community.js` provide a searchable directory of public listener profiles where `is_public` is true and member follow/unfollow controls.
- `listener-profile.html` and `assets/js/listener-profile.js` provide public member profiles, connection counts for signed-in viewers, and earned achievement displays.
- `notifications.html` and `assets/js/notifications.js` provide the signed-in member’s private social notification inbox and mark-as-read actions.
- `assets/css/community.css` styles the directory, member profiles, achievements, and notifications.
- The shared navigation links to Community and Notifications. Listener Studio links to a member’s public profile only when `is_public` is true and they have supplied a handle.
- Existing RLS is reused: public profiles only, owner-scoped follows, existing earned-achievement reads, and owner-only notifications. No browser-side achievement awards or notification creation are attempted; notification generation remains a backend responsibility.
- No database schema, rows, grants, policies, Storage settings, Edge Functions, or production settings were changed. Browser E2E and signed-in multi-account tests remain pending.

## Phase 1.6 — Community Circles

- `circles.html` and `assets/js/circles.js` provide Podcasting-only circle discovery, search, public-circle join actions, and creation for signed-in members.
- `circle.html` and `assets/js/circle.js` provide circle rules, member discussion posts, replies, upcoming events, and member-only RSVPs.
- `assets/css/circles.css` styles the responsive circle directory and detail experience.
- Circle queries are isolated to `branch_key = 'podcasting'`; other CrowRules divisions' community circles are not mixed into this directory. The current database snapshot has four public circles in the `community` branch and none in the `podcasting` branch, so this directory begins empty until members create Podcasting circles.
- Existing RLS controls public/private visibility, joining, membership, posts, replies, and RSVPs. The frontend does not add moderator-only announcements, private invitation management, media uploads, or event creation.
- No production schema, row, grant, policy, Storage, Edge Function, or settings changes were made. Browser E2E and multi-account testing remain pending.

## Phase 1.7 — Activity Feed and Live Network Updates

- `activity.html` and `assets/js/activity.js` combine new published episodes from followed shows, joined-circle discussions and upcoming events, followed-member achievements, and private notifications.
- Feed display preferences are stored locally on the device and can hide episode, circle, achievement, or notification categories.
- The feed listens for authorized Realtime notification inserts and circle post/event inserts. Followed-show episode updates are refreshed on page load or manual refresh because the current published episode view is not a Realtime subscription source.
- `notifications.html` supports all/unread filtering, marking one or all notifications read, and live notification inserts.
- The shared navigation and signed-in account menu link to Activity.
- Existing RLS and the current Realtime publication are reused. No notification generation or delivery settings, database schema, grants, policies, publication membership, Storage, Edge Functions, or production settings were changed.
- Browser E2E, multi-account privacy, Realtime reconnect, and mobile background/resume tests remain pending.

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

Remote episode drafts remain feature-gated off: the connected database currently has no matching draft RPC functions. Browser-local drafts are supported; do not enable remote draft mode until its server-side authorization and RPC contracts are deployed and reviewed.

## Phase 1.8 — Creator-to-Listener Engagement
- Episode detail pages now support published listener comments and authenticated personal like/unlike reactions using existing `podcast_episode_comments` and `podcast_episode_reactions` tables.
- Comments are public only when published; inserts bind to the signed-in user. Reactions are owner-scoped and limited by the existing database check to `like`.
- No threaded replies, public reaction totals, or creator-only announcement composer are exposed because the inspected database contracts do not yet safely support those capabilities.
- No production database schema, policies, grants, or settings were changed. See [Phase 1.8 documentation](docs/PHASE-1.8-CREATOR-ENGAGEMENT.md).

## Phase 1.9 — Creator Engagement Studio
- Creator Studio now includes a read-only inbox for up to 100 recent published listener comments on the signed-in creator's published episodes.
- Comment content is rendered as text and scoped to episode IDs already loaded through the authenticated Creator Studio workspace.
- The current episode-comment RLS permits public reading of published comments but does not grant creators moderation access; no hide/delete/reply controls or private feedback are exposed.
- See [Phase 1.9 documentation](docs/PHASE-1.9-CREATOR-ENGAGEMENT-STUDIO.md). No production database policies or schema were changed.

## Phase 2.0 — Creator Growth and Analytics
- Creator Studio now summarizes managed shows, published episodes, existing recorded play counters, and published listener comments, with a top-ten episode performance list.
- Uses existing `podcast_episodes.total_plays` / `play_count` values through creator-authorized RLS.
- No individual listener history is exposed. Retention, unique listeners, geographic breakdowns, and time-series trends require a privacy-reviewed aggregate backend.
- See [Phase 2.0 documentation](docs/PHASE-2.0-CREATOR-ANALYTICS.md). No production database changes were made.

## Phase 2.1 — Creator Growth Toolkit
- Creator Studio now generates shareable episode promotion copy, checks show/RSS metadata readiness, tracks browser-local creator goals, and plans campaigns in a local calendar.
- A manual creator check-in snapshot can be copied; it is not an automated weekly email or week-over-week analytics report.
- RSS readiness validates metadata presence and HTTPS URL shape only; it does not validate feed XML or directory approval.
- Campaigns and goals remain in user-scoped browser storage. No social posting, email sending, or production RSS changes are performed.
- See [Phase 2.1 documentation](docs/PHASE-2.1-CREATOR-GROWTH-TOOLKIT.md).

## Phase 2.2 — Podcast Distribution Center
- Creator Studio now checks show/RSS metadata readiness, tracks current directory status for managed shows, stores submission/listing links and notes, and displays existing distribution activity.
- Uses existing `podcast_distribution_status` and `podcast_distribution_events` with their creator-manager RLS rules.
- Directory status is manually maintained; no feed submission, OAuth connection, RSS XML validation, or automatic directory verification occurs.
- No production schema or policy changes. See [Phase 2.2 documentation](docs/PHASE-2.2-PODCAST-DISTRIBUTION-CENTER.md).

## Phase 2.3 — RSS Feed Health & Publishing Validation
- Creator Studio includes a manual, read-only RSS 2.0 validator with feed fetch, XML structure, channel metadata, sampled episode item/enclosure checks, artwork dimensions, and a sample enclosure HEAD check where CORS permits.
- Requests are creator-initiated, HTTPS-only, credential-free, time-limited, and capped at 2 MB. Browser CORS restrictions can prevent validation and are reported as unable to verify rather than as confirmed feed failures.
- No production feed, episode, schema, policy, or publishing records are changed. See [Phase 2.3 documentation](docs/PHASE-2.3-RSS-FEED-HEALTH.md).

## Phase 2.4 — Publishing Quality Control
- Creator Studio now reviews unpublished episodes for metadata, show notes, HTTPS audio/artwork URLs, recorded duration, parent-show publication, release timing, linked media processing/type/size, RSS readiness, and episode identifiers.
- Shows issue and recommendation counts, episode-level checks, and a copyable plain-text report. This is advisory only; it does not publish or modify episodes.
- Uses existing RLS-protected Creator Studio reads. No production database or publishing changes. See [Phase 2.4 documentation](docs/PHASE-2.4-PUBLISHING-QUALITY-CONTROL.md).

## Phase 2.5 — Creator Editorial Review Workflow
- Creator Studio can submit episode review requests through the existing RLS-protected `podcast_episode_editorial_reviews` table, display current review status and feedback, and resubmit after a revision request.
- Reviewer assignment and review decisions remain admin-only under the existing RLS policies; approval never publishes an episode.
- No schema, policy, grant, publishing, or production changes. See [Phase 2.5 documentation](docs/PHASE-2.5-EDITORIAL-REVIEW-WORKFLOW.md).

## Phase 2.6 — Editorial Administration Workbench
- Active CrowRules administrators can view the latest 100 editorial review requests, filter by status, assign a reviewer UUID, and record decisions and feedback through the existing RLS-protected review table.
- The interface checks the user's own active `cr_admins` record; Supabase RLS remains the authorization boundary. Reviewer directory, reviewer-only access, and notification dispatch are not included.
- No database schema, policy, grant, publishing, or production changes. See [Phase 2.6 documentation](docs/PHASE-2.6-EDITORIAL-ADMIN-WORKBENCH.md).

## Phase 2.7 — Reviewer Workload & Editorial Notification Visibility
- Admin workbench now summarizes reviewer assignments and workload, open unassigned/aged requests, and resolves reviewer display names only from public profiles. Creator Studio displays the signed-in user's own editorial notifications where available.
- Secure notification delivery and a complete eligible-reviewer directory are not available under current RLS contracts; no notifications are sent or inserted in this phase. See [Phase 2.7 documentation](docs/PHASE-2.7-REVIEWER-WORKLOAD-NOTIFICATION-VISIBILITY.md).


## Phase 3.0 — Creator Studio Production Operations Center

- Creator Studio now summarizes creator-visible production pipeline counts, editorial review state, approval handoff, scheduled releases in the next 30 days, overdue release dates, and recent review status updates.
- The dashboard uses existing RLS-protected records and is limited to the latest 100 episodes and their current review records. It is not a platform-wide administrator report or immutable audit log.
- All controls are navigational/read-only. No production stage, editorial status, release date, or publication state is changed. See [Phase 3.0 documentation](docs/PHASE-3.0-PRODUCTION-OPERATIONS-CENTER.md).


## Phase 3.1 — Administrator Operations & Audit Center

- The existing active-admin-gated Creator Studio workbench now includes platform-level show/episode totals, a recent administrator audit feed, and an explicit status notice for the not-deployed editorial notification worker.
- Uses existing RLS and the signed-in Supabase client. Episode breakdowns are based on the latest 1,000 records; the audit feed shows at most 30 events. No production data or permissions are changed.
- See [Phase 3.1 documentation](docs/PHASE-3.1-ADMIN-OPERATIONS-AUDIT-CENTER.md).


## Phase 3.2 — Notification Delivery Infrastructure & Monitoring

- Validated the live review, preference, and notification table contracts and corrected the source-only Phase 2.9 trigger/worker incompatibilities. Added expired processing-lease recovery and an administrator deployment-readiness panel. The migration and Edge Function remain undeployed; email and push remain disabled. See [Phase 3.2 documentation](docs/PHASE-3.2-NOTIFICATION-DELIVERY-INFRASTRUCTURE.md).


## Phase 3.3 — Notification Quality Assurance & Staging Test Suite

- Added offline Deno source-contract tests for editorial outbox trigger syntax/coverage, API privilege restrictions, worker authentication, atomic claims, retry recovery, and deduplication.
- Added a read-only SQL staging preflight for outbox schema, trigger installation, RLS, role privileges, and notification type compatibility.
- Live production inspection confirms the migration and worker remain undeployed. Staging integration scenarios are documented; no production schema or data was changed. See [Phase 3.3 documentation](docs/PHASE-3.3-NOTIFICATION-QUALITY-ASSURANCE.md).


## Phase 3.4 — Editorial Notification Staging Integration

- Added a transactional SQL integration test for assignment, resubmission, revision, approval, rejection, and no-op updates. The test is intended only for an isolated staging database and rolls back its fixture changes. Environment inspection found the existing preview branch has failed migrations, so no staging run or new branch provisioning was attempted. See [Phase 3.4 documentation](docs/PHASE-3.4-EDITORIAL-NOTIFICATION-STAGING-INTEGRATION.md).


## Phase 3.5 — Notification Worker Reliability & Concurrency

- Added per-claim UUID lease ownership, lease-token-guarded completion/retry/suppression, expired lease recovery, correct claimed-attempt retry accounting, and a database-enforced unique notification dedupe index.
- Worker response reports bounded operational counts without recipient data. Source contract tests and staging preflight now cover lease tokens and the unique index.
- Changes remain source-only: migration unapplied, Edge Function undeployed, no worker secrets or schedules configured. PostgreSQL concurrency and runtime behavior still require a healthy isolated staging project. See [Phase 3.5 documentation](docs/PHASE-3.5-NOTIFICATION-WORKER-RELIABILITY.md).


## Phase 3.6 — Notification Operations Dashboard

- Added `notification-operations.html` for active CrowRules administrators, linked from the Creator Studio admin operations panel.
- Added a server-side Edge Function that verifies the signed-in user and active `cr_admins` record before returning aggregate-only queue metrics. It does not return recipient IDs, notification titles/messages, or raw error details.
- Added queue counts, 24-hour volume/failure counts, oldest queued age, oldest processing lease age, and explicit channel readiness states.
- Dashboard is read-only and refresh is manual. If the outbox migration is absent or the Edge Function is not deployed, the UI reports metrics unavailable rather than inventing counts.
- CI type-checks both notification Edge Functions and runs source-contract tests. Endpoint source is committed only; no Edge Function deployed, no migration applied, no credentials configured, and no production settings changed. See [Phase 3.6 documentation](docs/PHASE-3.6-NOTIFICATION-OPERATIONS-DASHBOARD.md).


## Phase 3.7 — Notification Staging Deployment Gate

- Added a staging deployment and end-to-end acceptance runbook.
- Read-only Supabase inspection confirms the default branch is production, the existing `podcasting-stripe-test` branch is in `MIGRATIONS_FAILED`, the outbox migration is absent from production history, and neither editorial notification function is deployed.
- No healthy isolated staging database is currently available. A new Supabase branch may incur hourly compute charges and requires the organization ID and explicit cost approval.
- No branch was created; no migration, function, secret, schedule, or notification delivery was activated. See [Phase 3.7 staging deployment documentation](docs/PHASE-3.7-NOTIFICATION-STAGING-DEPLOYMENT.md).


## Phase 3.9 — Notification Worker Simulation & Failure Recovery

- Added a deterministic in-memory queue model and tests for competing claims, expired/null leases, stale-token fencing, retry backoff and exhaustion, duplicate delivery, disabled preferences, and successful completion.
- The simulation runs offline with Deno and sends no notifications. It is not a substitute for PostgreSQL concurrency or deployed Edge Function testing.
- See [Phase 3.9 documentation](docs/PHASE-3.9-WORKER-SIMULATION.md).


## Phase 3.10 — Notification Security & Abuse-Resistance Review

- Added request-size and authorization-header bounds to the operations endpoint and worker, plus a minimum 32-character worker shared-secret configuration requirement.
- Added source-contract regression checks and expanded push CI coverage. Server-side admin verification, service-role isolation, and aggregate-only operations reporting remain in place.
- Residual items include permissive CORS origin policy, gateway-level rate limiting, and deployed-environment validation; see [Phase 3.10 security review](docs/PHASE-3.10-NOTIFICATION-SECURITY-REVIEW.md).


## Phase 3.11 — Deployment Configuration & Environment Protection

- Notification operations CORS now fails closed unless exact approved origins are configured in `PODCAST_OPERATIONS_ALLOWED_ORIGINS`; wildcard origins are rejected.
- Added source regression checks and a deployment checklist for isolated environment secrets, unique staging/production credentials, and gateway-level rate limiting. No secrets were set and no functions were deployed.
- See [Phase 3.11 deployment configuration](docs/PHASE-3.11-DEPLOYMENT-CONFIGURATION.md).


## Phase 3.12 — Notification Deployment Preflight & Final Readiness

- Added offline preflight regression tests for exact-origin CORS, worker authentication and bounds, browser secret isolation, outbox role restrictions, CI coverage, and deployment approval requirements.
- Corrected the operations endpoint's numeric content-length and Bearer-token parsing patterns, and corrected the wildcard-CORS regression assertion.
- The preflight suite validates committed source contracts only; it does not inspect or configure live Supabase secrets, project refs, gateway rate limits, or deployed functions. Staging remains blocked pending a healthy isolated environment.
- See [Phase 3.12 deployment preflight](docs/PHASE-3.12-DEPLOYMENT-PREFLIGHT.md).


## Phase 3.13 — Free Disposable PostgreSQL Integration Environment

- Added a disposable PostgreSQL 17 service to GitHub Actions with synthetic Supabase-compatible roles and minimal prerequisite table fixtures.
- CI applies the editorial outbox migration, runs the SQL privilege/schema preflight, and executes the transactional trigger integration test against the ephemeral database.
- This is a PostgreSQL integration harness, not a complete Supabase staging project; hosted Auth, Edge Functions, gateway configuration, and delivery remain untested. No hosted project or production resources are touched.
- See [Phase 3.13 documentation](docs/PHASE-3.13-FREE-POSTGRES-INTEGRATION.md).

## Phase 3.14 — Notification Worker Runtime & Concurrency Integration

- Extended disposable PostgreSQL CI with two genuinely concurrent database sessions attempting the same compare-and-set queue claim; only one may acquire the row.
- Added database integration checks for stale-token fencing, expired-lease recovery, fifth-attempt terminal failure, and the unique notification deduplication index.
- These are PostgreSQL queue-contract tests, not an invocation of the deployed Edge Function or a full Supabase runtime. The worker remains undeployed and notification delivery remains disabled.
- See [Phase 3.14 documentation](docs/PHASE-3.14-WORKER-CONCURRENCY-INTEGRATION.md).

## Phase 3.15 — Sitewide Navigation Organization

- Reorganized the shared header into Home, Discover, Our network, Community, and Studios destinations; grouped Community links include the member directory, activity feed, circles, and notifications.
- Added a compact signed-in Account menu, consistent multi-column footer navigation, current-page states, keyboard-operable native menus, mobile close behavior, and visible focus styles.
- Kept the December 10 countdown landing page separate and unchanged. All 15 functional pages continue using the shared shell.
- Added Deno regression tests for navigation structure, mobile/accessibility behavior, account sign-out wiring, and shared-shell coverage.
- See [Phase 3.15 sitewide navigation documentation](docs/PHASE-3.15-SITEWIDE-NAVIGATION.md).


## Phase 3.16 — Global Search & Discovery
- The shared header provides global search for published podcasts, published episodes, and creator/host names attached to matching published shows.
- Search opens as an accessible dialog from the header or the `/` shortcut, supports Escape dismissal, and renders catalog values as text nodes.
- Search reuses existing public catalog queries and RLS; it does not introduce a backend search service or community-member index.
- See [Phase 3.16 documentation](docs/PHASE-3.16-GLOBAL-SEARCH.md).


## Phase 3.17 — Search Results & Discovery Refinement
- Added a dedicated search results page with content-type and category filters, sorting, and shareable query URLs.
- Results link to the existing published podcast and episode detail pages; creators are derived from published show host names.
- See [Phase 3.17 documentation](docs/PHASE-3.17-SEARCH-RESULTS.md).


## Phase 3.22 — Playlist Studio

- Listener Studio can edit playlist names/descriptions, toggle the existing public/private visibility flag, drag-and-drop reorder episodes, and remove individual playlist items.
- Playlist artwork preview uses the first episode's thumbnail/show artwork; custom image upload and public share URLs are not enabled without an established schema/route contract.
- Existing player queue behavior is reused. Writes remain owner/playlist scoped and no production schema changes are made. See [Phase 3.22 documentation](docs/PHASE-3.22-PLAYLIST-STUDIO.md).


## Phase 3.23 — Listener Queue & Playback Experience

- The shared media player now exposes its upcoming queue, supports add-to-queue and play-next actions, and lets listeners reorder or remove upcoming tracks and clear the upcoming list.
- Listener Studio exposes queue actions alongside saved, history, and continue-listening episodes. Queue persistence remains session-scoped and honors the existing remember-queue preference.
- The currently playing item is protected from accidental removal/reordering in the queue panel. Existing playback, resume, speed, and media URL checks are retained. See [Phase 3.23 documentation](docs/PHASE-3.23-LISTENER-QUEUE.md).


## Phase 3.24 — Sleep Timer & Listening Sessions

- Shared player supports 15/30/45/60-minute sleep timers and stop-at-end-of-current-episode mode. Selecting Off cancels the timer; timed expiry pauses playback and preserves the queue.
- Playback speed persists locally and is restored on player initialization. A session listening-time counter accumulates actual playback deltas in sessionStorage and can be reset.
- Session totals and speed remain device/session-local; no listening data is written to Supabase. Existing queue/resume and HTTPS media protections are retained. See [Phase 3.24 documentation](docs/PHASE-3.24-SLEEP-TIMER-SESSIONS.md).


## Phase 3.25 — Listener Listening Statistics & Personal Insights

- Listener Studio expands its personal insights with recent-history listening time, completed episode count, average recorded listening duration, current browser-session time, a seven-day listening trend, and the five most-listened shows.
- Statistics are derived from the existing latest 60 RLS-filtered listener history entries; the seven-day view is therefore a recent-history snapshot, not a complete lifetime analytics report. Session time is browser-session-local.
- No new database queries, schema, RLS, grants, or production data changes. See [Phase 3.25 documentation](docs/PHASE-3.25-LISTENER-INSIGHTS.md).


## Phase 3.26 — Listener Achievements & Personal Goals

- Listener Studio now recognizes ten private milestones across first listen, completed episodes, recorded listening time, consecutive-day streaks, and followed shows.
- Listeners can set a weekly listening target from 15 to 2,000 minutes and view progress against the latest 60 history entries.
- Achievement dates and goal settings are account-scoped browser-local data; they do not sync across devices. No public leaderboard or production database changes. See [Phase 3.26 documentation](docs/PHASE-3.26-LISTENER-ACHIEVEMENTS.md).


## Phase 3.27 — Listener Profile Customization

- Added a live listener profile card preview with display name, public handle, and bio.
- Added Crimson, Pacific Gold, and Evergreen Ice accent choices. Accent preference is account-scoped and saved locally on this browser; it does not change public profile data or database permissions.
- Existing profile fields continue using the current `cr_podcast_profiles_v5` account-scoped save flow. See [Phase 3.27 documentation](docs/PHASE-3.27-LISTENER-PROFILE.md).


## Phase 3.28 — Listener Following Activity

- Listener Studio now displays a recent-episode feed sourced from published episodes belonging only to shows the signed-in listener follows.
- The feed is newest-first, limited to 40 episodes, and links to the show and episode pages. It does not expose the listener's private listening history or create public social activity.
- See [Phase 3.28 documentation](docs/PHASE-3.28-FOLLOWING-ACTIVITY.md).


## Phase 3.29 — Listener New Episode Alerts

- Listener Studio now identifies newly published episodes from followed shows and presents a private unread-alert list with a mark-all-read action.
- Alert state is account-scoped in browser local storage. The first visit establishes a baseline, preventing the existing catalog from appearing as a flood of new alerts.
- This is an in-app, browser-local experience only. It does not send email, push notifications, or write to the production notification system.
- See [Phase 3.29 documentation](docs/PHASE-3.29-EPISODE-ALERTS.md).


## Phase 3.30 — Listener Notification Preferences

- Added independent controls for the in-app New Episode Alerts panel and Following Activity feed.
- Preferences are saved per signed-in account in browser local storage; both feeds remain enabled by default.
- Disabling a feed hides it without deleting alert history or changing followed shows.
- This controls only Listener Studio display. It does not configure or enable email, push, or server-side notifications.
- See [Phase 3.30 documentation](docs/PHASE-3.30-NOTIFICATION-PREFERENCES.md).


## Phase 3.31 — Listener Notification Center

- Consolidated New Episode Alerts, Following Activity, and their display preferences into one accessible, responsive Notification Center in Listener Studio.
- Added a combined unread/update summary and retained separate controls for each feed.
- Existing browser-local, account-scoped state is preserved; no new notification delivery or backend writes are introduced.
- See [Phase 3.31 documentation](docs/PHASE-3.31-NOTIFICATION-CENTER.md).


## Phase 3.32 — Listener Notification History & Archive

- Added a browser-local archive of detected followed-show episode alerts, with All, Unread, and Read filters.
- Added per-alert mark read/unread controls while preserving Mark all read.
- Alert snapshots are account-scoped and bounded to the latest 100 items; the existing first-visit baseline prevents an initial alert flood.
- No notification delivery or backend writes are introduced.
- See [Phase 3.32 documentation](docs/PHASE-3.32-NOTIFICATION-ARCHIVE.md).


## Phase 3.33 — Notification Archive Search & Retention

- Added local search across episode and show titles, read-status filtering, and newest/oldest/title sorting.
- Added configurable retention of the latest 30, 60, or 100 alerts and a clear-read action.
- Retention preference and archive remain account-scoped in browser storage; no backend notification writes or delivery are introduced.
- See [Phase 3.33 documentation](docs/PHASE-3.33-NOTIFICATION-TOOLS.md).


Phase 3.33 validation follow-up: the archive regression assertion now checks the configurable retention limit rather than the previous fixed 100-item cap.


## Phase 3.34 — Listener Notification Accessibility Polish

- Added accessible live status and list semantics to the notification center.
- Added contextual labels for episode links and read-state controls, plus pressed-state semantics.
- Disabled actions when no matching alerts exist.
- Improved keyboard focus visibility, mobile touch targets, and reduced-motion behavior.
- No backend notification delivery or production database changes.
- See [Phase 3.34 documentation](docs/PHASE-3.34-NOTIFICATION-ACCESSIBILITY.md).


## Phase 3.35 — Notification Preferences & Personalization

- Added a reversible pause control for the Listener Studio notification center.
- Pausing hides the new-episode and following-activity panels without deleting alert history or suppressing episode detection.
- Pause state is saved with the existing account-scoped, browser-local notification preferences.
- No backend, production database, push, or email delivery changes.
- See [Phase 3.35 documentation](docs/PHASE-3.35-NOTIFICATION-PREFERENCES.md).

 
## Phase 3.36 — Personalized Listener Dashboard

- Added a Listener Studio dashboard with live counts for continue-listening episodes, followed shows, saved episodes, and unread alerts.
- Added direct shortcuts to listening history, playlists, recommendations, and profile settings; dashboard cards navigate to their corresponding Listener Studio sections.
- Metrics reuse the existing account-scoped queries and local alert state. No new tables, production schema changes, or notification delivery are introduced.
- See [Phase 3.36 documentation](docs/PHASE-3.36-LISTENER-DASHBOARD.md).

 
## Phase 3.37 — Personalized Listening Recommendations

- Recommendation ranking now considers listener-selected category interests alongside existing listening affinity and network rankings.
- Each recommendation explains why it appears when a reason is available.
- Listeners can dismiss irrelevant suggestions and restore dismissed items later.
- Interest and dismissal preferences are stored locally per account in the current browser. No database schema or production notification changes are introduced.
- See [Phase 3.37 documentation](docs/PHASE-3.37-PERSONALIZED-RECOMMENDATIONS.md).

 
## Phase 3.38 — Listener Discovery & Recommendation Feedback

- Added show-level Like and Fewer like this feedback, plus category-level More in this category controls.
- Recommendation ranking incorporates listener feedback and gives priority to fresh suggestions instead of repeatedly surfacing recently recommended shows.
- Added a Recently Recommended shelf so listeners can revisit recent suggestions.
- Feedback and recent recommendation history are account-scoped browser-local data. No new tables, migrations, RLS changes, or production delivery settings are introduced.
- See [Phase 3.38 documentation](docs/PHASE-3.38-RECOMMENDATION-FEEDBACK.md).

 
## Phase 3.39 — Listener Discovery Controls & Transparency

- Each recommendation now explains its ranking context through an accessible expandable “Why am I seeing this?” disclosure.
- Listeners can reset recommendation feedback without changing their topic interests or dismissed suggestions.
- Added separate controls to clear recently recommended history and saved topic interests.
- Added clear browser-local storage and privacy explanations.
- Reset actions are intentionally scoped: feedback reset preserves interests and dismissals, while discovery-history clearing does not reset recommendation feedback.
- All controls affect only the current signed-in account's browser-local personalization data. No new database tables, migrations, RLS changes, or production delivery settings.
- See [Phase 3.39 documentation](docs/PHASE-3.39-DISCOVERY-TRANSPARENCY.md).


## Phase 3.40 — Listener Discovery Experience Polish

- Added live search across show titles, categories, descriptions, and author names.
- Added category filtering and sorting by personalized relevance, network popularity, or show title.
- Added live matching-result counts and helpful empty-filter messaging.
- Increased the visible recommendation set from six to twelve while preserving existing ranking, feedback, and recent-history behavior.
- Filter controls use responsive layouts, visible keyboard focus, and live result announcements.
- See [Phase 3.40 documentation](docs/PHASE-3.40-DISCOVERY-FILTERS.md).


## Phase 3.41 — Listener Discovery Collections

- Added curated shelves for featured shows, network popularity, saved interests/listening activity, Pacific Northwest voices, and hidden gems.
- Collections are derived from the published catalog and existing network ranking data; empty collections are omitted.
- Collection links open the existing podcast detail page. No new backend tables or data collection are introduced.
- See [Phase 3.41 documentation](docs/PHASE-3.41-DISCOVERY-COLLECTIONS.md).


## Phase 3.42 — Listener Collection Interaction

- Added browser-local, account-scoped saved collection controls.
- Added expand/collapse browsing for complete collection shelves.
- Added direct follow actions for collection shows.
- Added queue-latest-episodes actions using the existing published episode catalog and playback queue.
- No new backend tables or production schema changes.
- See [Phase 3.42 documentation](docs/PHASE-3.42-COLLECTION-INTERACTIONS.md).


## Phase 3.43 — Listener Saved Collections Studio

- Added a dedicated saved collections area in Listener Studio.
- View and remove saved discovery collections.
- Create custom collections with duplicate-name protection.
- Add shows from discovery shelves and remove shows from custom collections.
- Custom collection contents and saved collection identifiers remain account-scoped in browser storage.
- See [Phase 3.43 documentation](docs/PHASE-3.43-SAVED-COLLECTIONS-STUDIO.md).


## Phase 3.44 — Listener Collection Experience Enhancements

- Custom collections support short descriptions and four built-in artwork treatments.
- Move shows up or down to arrange collection order.
- Queue the latest published episode from each show in a custom collection.
- Explicit Share action uses the device's native share sheet or copies collection details when supported. Nothing is shared automatically; custom collections remain private until the listener chooses to share their details.
- No database schema or permission changes.
- See [Phase 3.44 documentation](docs/PHASE-3.44-COLLECTION-EXPERIENCE-ENHANCEMENTS.md).


## Phase 3.45 — Listener Collection Discovery and Management

- Search custom collections by collection name, description, and included show titles.
- Filter collections to all, populated, or empty.
- Sort by recently updated, name, or show count.
- Duplicate a collection, preserving its description, artwork, and show order.
- Export a custom collection as a portable JSON file with show links.
- Improved empty and no-results guidance.
- See [Phase 3.45 documentation](docs/PHASE-3.45-COLLECTION-DISCOVERY-MANAGEMENT.md).



## Phase 3.46 — Listener Collection Backup, Import & Restore

- Export all custom collections as a versioned CrowRules JSON backup while retaining support for previously exported single-collection files.
- Import validates JSON structure, collection names, artwork values, description lengths, and bounded show identifiers before saving.
- Merge mode combines same-name collections and de-duplicates show IDs. Replace mode requires an explicit browser confirmation before replacing the current custom collection set.
- Imports remain scoped to the signed-in account's current browser storage. No cloud sync, database writes, schema changes, RLS changes, or production activation are introduced.
- See [Phase 3.46 documentation](docs/PHASE-3.46-COLLECTION-BACKUP-RESTORE.md).


## Phase 3.47 — Cross-Device Collection Sync Planning

- Audited existing browser-local custom collections and Supabase playlist/collection structures.
- Confirmed that existing episode-playlist tables and community bookmark collections have different data contracts; neither should be repurposed for show-based custom collections.
- Documented a dedicated private collection model, owner-scoped RLS, explicit Data API exposure review, local-first synchronization, optimistic concurrency, offline retry, deletion tombstones, and rollback requirements.
- Planning only: no database objects, migrations, policies, grants, sync code, secrets, or production settings changed.
- See [Phase 3.47 documentation](docs/PHASE-3.47-CROSS-DEVICE-COLLECTION-SYNC-PLAN.md).


## Phase 3.48 — Collection Sync Simulation

- Added a deterministic, in-memory Deno simulator for two-device collection edits, offline retry/idempotency, add/remove merging, stale reorder conflicts, deletion tombstones, account isolation, and interrupted batch recovery.
- This is test-only: no production sync, database schema, RLS, grants, API exposure, or browser behavior changed. See [Phase 3.48 simulation](docs/PHASE-3.48-COLLECTION-SYNC-SIMULATION.md).


## Phase 3.49 — Collection Sync Conflict Resolution

- Defined listener-facing conflict categories, safe defaults, explicit choices, item-level merge rules, tombstone-based restore behavior, account-switch queue isolation, accessibility, privacy, and pre-implementation acceptance tests.
- No sync service, listener UI, production schema, RLS, grants, or production writes were introduced. See [Phase 3.49 conflict resolution design](docs/PHASE-3.49-COLLECTION-SYNC-CONFLICT-RESOLUTION-DESIGN.md).


## Phase 3.50 — Listener Conflict Review Prototype

- Added an isolated, in-memory prototype to compare device snapshots, preview explicit conflict choices, cancel without losing either candidate, and restore deleted collections under fresh IDs.
- The prototype is not connected to Listener Studio, Supabase, Auth, browser storage, production navigation, or live data. No production changes were made.
- See [Phase 3.50 prototype documentation](docs/PHASE-3.50-LISTENER-CONFLICT-REVIEW-PROTOTYPE.md).


## Phase 3.51 — Collection Sync Client Architecture

- Added an isolated in-memory client coordinator contract for account-scoped operations, exact server acknowledgements, bounded retry metadata, optimistic-concurrency conflicts, and account-switch quarantine.
- The coordinator is not connected to production pages, Supabase Auth, browser storage, or a remote adapter. No production synchronization or schema changes were introduced.
- See [Phase 3.51 client architecture](docs/PHASE-3.51-COLLECTION-SYNC-CLIENT-ARCHITECTURE.md).


## Phase 3.52 — Remote Sync API Contract

- Added a transport-neutral request/response contract and validation tests for authenticated collection sync, idempotency, revision conflicts, explicit rejection, and retryable failures.
- Server authorization requirements are documented; no endpoint, database schema, grants, RLS, secrets, or production sync activation were introduced.
- See [Phase 3.52 API contract and authorization design](docs/PHASE-3.52-REMOTE-SYNC-API-CONTRACT.md).


## Phase 3.53 — Server Authorization and Idempotency Simulation

- Added a disposable PostgreSQL 17 security simulation for owner isolation, forged-owner rejection, parent/child RLS, idempotent replay, idempotency-key misuse, revision conflicts, transactional rollback, tombstones, and restore-as-new-ID.
- The CI-only schema is rolled back; no production Supabase objects or data are changed.
- See [Phase 3.53 server authorization simulation](docs/PHASE-3.53-SERVER-AUTHORIZATION-SIMULATION.md).


## Phase 3.54 — Authenticated Remote Sync Endpoint Prototype

- Added an isolated fetch-compatible endpoint prototype with bearer verification adapter, strict request validation, verified-principal injection, safe response mapping, and internal-error redaction.
- Seven Deno tests cover authentication boundaries and response behavior. No Supabase SDK, production endpoint, credentials, or live sync integration is included.
- See [Phase 3.54 endpoint prototype](docs/PHASE-3.54-AUTHENTICATED-SYNC-ENDPOINT-PROTOTYPE.md).


## Phase 3.55 — Remote Sync Repository Adapter and End-to-End Simulation

- Added an isolated in-memory repository adapter for owner-scoped collections, revisions, idempotency, tombstones, and simulated atomic commits.
- Eight Deno tests exercise the complete authenticated endpoint-to-adapter path, including replay, conflict, privacy, rollback, create, and reorder behavior.
- See [Phase 3.55 repository adapter](docs/PHASE-3.55-REMOTE-SYNC-REPOSITORY-ADAPTER.md).


## Phase 3.56 — PostgreSQL Remote Sync Transaction Integration

- Added a disposable PostgreSQL 17 transaction fixture for owner-scoped collection sync, RLS, advisory-lock idempotency, revision conflicts, ordered item mutations, tombstones, and atomic rollback.
- The fixture uses a `SECURITY INVOKER` function and derives ownership from the simulated `auth.uid()` context. It is CI-only and rolls back its schema; no production Supabase changes are made.
- See [Phase 3.56 PostgreSQL integration](docs/PHASE-3.56-REMOTE-SYNC-POSTGRES-INTEGRATION.md).


## Phase 3.57 — Concurrent Multi-Session Remote Sync

- Added a real multi-session PostgreSQL race test for duplicate operation replay, competing revision updates, and idempotency-key misuse.
- The integration runs against disposable PostgreSQL 17 in CI and cleans up its temporary schema.
- See [Phase 3.57 concurrency testing](docs/PHASE-3.57-CONCURRENT-REMOTE-SYNC.md).


## Phase 3.58 — Production Cross-Device Sync Readiness Audit

- Completed a read-only audit of the live Supabase collection model, relevant RLS policies and grants, Supabase Advisors, and the isolated sync prototypes.
- Decision: no-go for production sync until Data API exposure, least-privilege grants, real Auth verification, user-scoped persistence, endpoint hardening, and two-account staging verification are complete.
- No production schema, policy, grant, Data API setting, secret, Edge Function, or live sync behavior was changed.
- See [Phase 3.58 production sync readiness audit](docs/PHASE-3.58-PRODUCTION-SYNC-READINESS-AUDIT.md).

## Phase 3.59 — Staging-Only Collection Sync Implementation Blueprint

- Defined the proposed dedicated private collection, collection-show, and idempotency-ledger model; user-scoped Auth/RLS path; invoker RPC boundary; and transactional revision/idempotency algorithm.
- Specified Edge Function ingress hardening: explicit OPTIONS/CORS, bounded request body before parsing, verified Auth identity, shared rate limiting, redacted logs, and safe response envelopes.
- Added a non-executable SQL design sketch and offline contract tests. This is design only: no migration was created or applied, no staging infrastructure was provisioned, and production remains NO-GO pending the listed verification gates and separate approval.
- See [Phase 3.59 staging implementation blueprint](docs/PHASE-3.59-STAGING-IMPLEMENTATION-BLUEPRINT.md).

## Phase 3.60 — Disposable PostgreSQL Implementation and Rollback Rehearsal

- Added a CI-only PostgreSQL 17 fixture for the proposed collection, ordered show membership, and idempotency ledger model, with RLS, role grants, a `SECURITY INVOKER` transaction function, replay/conflict handling, and tombstones.
- Rehearses add, reorder, rename, remove/delete safety, two-account isolation, idempotency mismatch, transaction rollback, and DDL rollback. The fixture schema is rolled back and verified absent after the run.
- This is a disposable test fixture, not a deployable migration. No hosted staging or production resources are changed.
- See [Phase 3.60 disposable sync rollback rehearsal](docs/PHASE-3.60-DISPOSABLE-SYNC-ROLLBACK-REHEARSAL.md).

## Phase 3.61 — Remote Sync Endpoint Security Hardening

- Hardened the isolated endpoint with exact-origin CORS and OPTIONS handling, a bounded streaming request-body reader, JSON/UTF-8 checks, authenticated-principal rate-limit adapter, 429 retry guidance, and fail-closed limiter behavior.
- Updated prior endpoint and repository integration tests to provide explicit test-only origin and rate-limit adapters.
- Added focused tests for preflight, origin rejection, streamed byte caps, content type, rate limiting, safe errors, and no-store responses.
- No deployed Edge Function, real Auth integration, secrets, Supabase schema/RLS/grants, or production behavior changed. See [Phase 3.61 endpoint security hardening](docs/PHASE-3.61-ENDPOINT-SECURITY-HARDENING.md).

## Phase 3.62 — Shared Rate-Limiter Simulation

- Added a deterministic fixed-window limiter and bounded in-memory atomic store that can be shared by multiple endpoint instances in one JavaScript runtime.
- Simulated concurrent requests, principal/namespace isolation, fixed-window resets, retry timing, key pruning, capacity exhaustion, and limiter outages.
- Confirmed the endpoint applies one shared quota before repository mutation across separate handlers.
- This is not a distributed or durable production limiter. No service was provisioned, no credentials were configured, and no Supabase or production settings changed. See [Phase 3.62 shared rate-limiter simulation](docs/PHASE-3.62-SHARED-RATE-LIMITER-SIMULATION.md).

## Phase 3.63 — Shared Rate-Limiter Backend Architecture

- Compared PostgreSQL atomic quota enforcement with a Redis-compatible shared store.
- Selected a Postgres transaction-bound per-user quota for the first authenticated sync release, paired with independent upstream IP/request-rate controls. Redis remains the scale-out option when measured contention or throughput justifies another service.
- Documented atomicity, identity derivation, private-schema/RLS/grant requirements, cleanup, fail-closed behavior, observability, staging gates, and migration criteria.
- Design only: no table, RPC, cron job, secret, rate-limit service, staging project, or production setting was provisioned or changed. See [Phase 3.63 shared rate-limiter backend design](docs/PHASE-3.63-SHARED-RATE-LIMITER-BACKEND-DESIGN.md).

## Phase 3.64 — Disposable PostgreSQL Rate-Limiter Implementation

- Added a CI-only fixed-window counter and atomic conditional-upsert function in a temporary `phase364` schema. Verified identity is derived through the synthetic `auth.uid()` test shim.
- Added independent-session concurrency coverage (32 requests, quota seven), principal/route isolation, retry timing, fixed-window rollover, transaction rollback, direct-table denial, and bounded cleanup.
- The backing counter is inaccessible directly to API roles; the narrowly granted private-schema function is intentionally `SECURITY DEFINER` in this disposable fixture and requires a separate production ownership/security review.
- This is not a deployable migration and does not validate JWT signatures. No live Supabase objects, grants, RLS, Edge Functions, secrets, schedulers, or production settings changed. See [Phase 3.64 disposable PostgreSQL rate-limiter rehearsal](docs/PHASE-3.64-DISPOSABLE-POSTGRES-RATE-LIMITER.md).


## Phase 3.65 — Staging Authentication and Rate-Limit Security Blueprint

- Defines the supported Supabase Auth verification boundary using verified claims, signing-key rotation handling, and optional fresh-user lookup; caller-controlled identity and unverified session data are rejected.
- Connects endpoint ordering, shared PostgreSQL quota enforcement, private function ownership/grants, two-user staging acceptance, monitoring, and rollback gates.
- Static contract tests only. No staging project, Auth verifier, secret, database object, or endpoint was provisioned or deployed.
- [Security blueprint](docs/PHASE-3.65-STAGING-AUTH-RATE-LIMIT-SECURITY-BLUEPRINT.md)


## Phase 3.66 — Supabase Auth Verifier Prototype

- Adds an isolated adapter around `supabase.auth.getClaims(accessToken)` with strict issuer, audience, role, anonymous-user, UUID subject, and time-claim checks.
- Delegates signature verification and JWKS/key-rotation handling to the supported Supabase SDK; no local JWT decoding or custom cryptography.
- Adds fake-client contract tests for malformed/expired tokens, anonymous identities, forged metadata, and simulated JWKS failures. These are not live cryptographic or staging tests.
- No Auth project, credentials, secrets, network verifier, database objects, or endpoint deployment were created.
- [Phase 3.66 verifier prototype](prototypes/supabase-auth-verifier.js) · [Tests](supabase/tests/phase-3.66-supabase-auth-verifier.test.ts) · [Documentation](docs/PHASE-3.66-SUPABASE-AUTH-VERIFIER-PROTOTYPE.md)


## Phase 3.67 — Endpoint Integration Simulation

- Composes the Phase 3.66 Supabase Auth claims verifier with the Phase 3.61 hardened endpoint through an isolated dependency-injection adapter.
- Integration tests prove verified identity flows to quota/repository, invalid/expired/anonymous tokens stop before quota, quota runs before parsing, and limiter failures/denials prevent mutations.
- Uses fake Auth claims, an in-memory quota store, and repository spies; no live Supabase, distributed quota, staging project, secrets, or production resources.
- [Integration adapter](prototypes/supabase-collection-sync-endpoint.js) · [Tests](supabase/tests/phase-3.67-endpoint-integration.test.ts) · [Documentation](docs/PHASE-3.67-ENDPOINT-INTEGRATION-SIMULATION.md)


## Phase 3.68 — User-Scoped Supabase Repository Adapter Simulation

- The endpoint forwards only its already-verified bearer token to the trusted repository adapter; request JSON cannot supply authentication.
- Added an isolated repository adapter that creates a fresh user-scoped client per operation and maps database outcomes to safe endpoint responses.
- Tests cover per-user client separation, missing credentials, revision conflicts, hidden ownership, tombstones, idempotency mismatch, and fail-closed database errors.
- The actual Supabase client factory and RPC/query remain injected; no service-role key, live schema, staging project, or production integration is used.
- [Adapter](prototypes/supabase-collection-sync-repository.js) · [Tests](supabase/tests/phase-3.68-supabase-repository-adapter.test.ts) · [Documentation](docs/PHASE-3.68-SUPABASE-REPOSITORY-ADAPTER-SIMULATION.md)


## Phase 3.69 — Remote Sync End-to-End Simulation

- Composes verified Supabase Auth claims, hardened endpoint, per-user rate limiting, user-scoped client adapter, and deterministic database behavior in one integration harness.
- Exercises two-user isolation, idempotent retries, stale revisions, tombstones, rollback/retry, and quota enforcement.
- All clients, claims, storage, and database behavior are simulated; no real Supabase/RLS/Postgres request or production resource is used.
- [End-to-end tests](supabase/tests/phase-3.69-remote-sync-end-to-end.test.ts) · [Phase documentation](docs/PHASE-3.69-REMOTE-SYNC-END-TO-END-SIMULATION.md)


## Phase 3.70 — Staging Integration Readiness

- Documents the server-side user-client contract, Auth/signing-key rotation checks, Data API/grant review, two-user RLS test matrix, transactional idempotency/concurrency requirements, shared rate-limiter controls, observability, and rollback gates.
- Documentation only: no staging or production resources, schemas, grants, RLS policies, secrets, functions, or deployment settings were changed. Staging remains NO-GO pending evidence and explicit approval.
- [Staging integration readiness package](docs/PHASE-3.70-STAGING-INTEGRATION-READINESS.md)


## Phase 3.71 — Read-Only Supabase Integration Inventory

- Inventories tracked migrations, SQL drafts, collection-sync design artifacts, prototype adapters, browser client boundary, and the historical Phase 3.58 live-audit findings.
- Clearly distinguishes repository evidence and historical live observations from a fresh live Supabase inspection; no live queries or resource changes were made in this phase.
- [Read-only integration inventory](docs/PHASE-3.71-READ-ONLY-SUPABASE-INTEGRATION-INVENTORY.md)

## Phase 3.72 — Staging Schema and Transport Architecture Decision

- Selects a conditional Edge Function + request-scoped user client + single transactional RPC architecture for future listener show-collection sync.
- Defines the private-schema/RLS/RPC boundary, rejects service-role listener access and reuse of episode playlists/community bookmarks, and records the catalog-FK, grants, RLS, Data API, and staging evidence gates.
- Architecture direction only: no live Supabase access, migration, grant, policy, secret, Edge Function, or deployment change.
- [Staging schema and transport architecture decision](docs/PHASE-3.72-STAGING-SCHEMA-TRANSPORT-ARCHITECTURE-DECISION.md)

## Phase 3.73 — Read-Only Staging Inspection Query Pack

- Adds a SELECT-only SQL inventory for catalog keys, collection/playlist objects, RLS policies, grants, routine privileges, dependencies, and Postgres metadata.
- Separates SQL-observable evidence from Dashboard-only Data API exposure and PostgREST settings.
- Includes staging identity preconditions, evidence worksheet, and stop conditions.
- Prepared only: no Supabase project was queried and no database or deployment settings were changed.
- [Read-only staging inspection query pack](docs/PHASE-3.73-READ-ONLY-STAGING-INSPECTION-QUERY-PACK.md)

## Phase 3.74 — Disposable Staging Inspection Verification

- Adds a disposable PostgreSQL fixture to verify catalog primary keys and foreign keys, RLS state and ownership policies, grants, PUBLIC/anon RPC denial, and SECURITY INVOKER behavior.
- Exercises two-user row isolation and owner-field spoof rejection, then rolls the entire fixture back and checks that its schema is gone.
- Adds a Deno contract test that keeps the Phase 3.73 inspection SQL SELECT-only.
- CI-only: no live Supabase project is queried and no staging or production schema is modified.
- [Phase 3.74 verification notes](docs/PHASE-3.74-DISPOSABLE-STAGING-INSPECTION-VERIFICATION.md)

## Phase 3.75 — Staging Implementation Preflight

- Maps the current application-level show catalog to `podcasts.id` and episode parent references to `podcast_public_episodes.podcast_id`, while explicitly distinguishing source-code evidence from verified database constraints.
- Confirms Listener Studio's v5 playlist tables remain episode-based and custom show collections remain browser-local.
- The connected Supabase project inventory showed only the known production project; no staging project was listed. Production was not queried.
- Formal decision: repository preflight complete; staging implementation remains **NO-GO** until a dedicated staging project is identified and approved and its catalog, grants, RLS, and Data API settings are inspected read-only.
- [Phase 3.75 preflight and go/no-go report](docs/PHASE-3.75-STAGING-IMPLEMENTATION-PREFLIGHT.md)

## Phase 3.76 — Staging Environment Decision Package

- Defines the isolation, authentication, data, credentials, delivery, deployment, backup, and cost requirements for a dedicated Supabase staging environment.
- Proposes a staging-only project name for discussion; no project was created.
- Preserves the no-paid-project/no-paid-branch constraint and requires explicit approval before provisioning or any hosted changes.
- Includes post-provisioning go/no-go gates and distinct staging/production credential boundaries.
- [Phase 3.76 environment decision package](docs/PHASE-3.76-STAGING-ENVIRONMENT-DECISION-PACKAGE.md)

## Phase 3.77 — Supabase Deployment Environment Guards

- Adds a fail-closed local guard for explicit staging/production selection, canonical HTTPS project URL validation, and matching project-ref validation.
- Rejects the known production project as a staging target; production requires an explicit approval flag.
- Rejects secret/service-role key use as the browser publishable key.
- Adds synthetic Deno contract tests to CI. No Supabase connection or live deployment is performed.
- [Phase 3.77 deployment environment guard documentation](docs/PHASE-3.77-SUPABASE-DEPLOYMENT-ENVIRONMENT-GUARDS.md)

## Phase 3.78 — Static Pages Deployment Safety Audit

- Audits the checked-in workflow and root entry pages without changing GitHub Pages settings.
- Adds regression tests preserving the December 10 countdown in `index.html` and keeping `home.html` separate.
- Records that GitHub Pages source, environment approvals, repository secrets, and branch rules remain unverified settings requiring a manual review before launch.
- [Phase 3.78 Pages deployment safety audit](docs/PHASE-3.78-STATIC-PAGES-DEPLOYMENT-SAFETY-AUDIT.md)

## Phase 3.79 — Production-Facing Browser Security Audit

- Audits public browser configuration, Supabase SDK/session setup, Creator Studio user/show scoping, listener private-data queries, admin UI checks, and server-side notification operations verification.
- Adds static regression tests against privileged credential exposure and unsafe feature activation.
- Explicitly distinguishes client-side query filters from database-enforced RLS; live database policies, grants, Storage policies, and provider secrets remain unverified.
- [Phase 3.79 browser security audit](docs/PHASE-3.79-PRODUCTION-BROWSER-SECURITY-AUDIT.md)


## Phase 3.80 — RLS Acceptance Matrix

- Prepares a table-by-table authorization matrix from observed browser and server source, including public catalog, listener-owned data, community/circles, creator/editorial operations, admin records, media, and notification queues.
- Defines positive/negative two-user tests for owner read/write/delete, parent-child ownership, admin revocation, Realtime, Storage, views, and function boundaries.
- **Acceptance remains NOT VERIFIED:** live policies, grants, views, Storage and Realtime settings require read-only inventory and tests in a dedicated staging project. Production was not queried or changed.
- [Phase 3.80 RLS acceptance matrix](docs/PHASE-3.80-RLS-ACCEPTANCE-MATRIX.md) · [Contract test](supabase/tests/phase-3.80-rls-acceptance-matrix.test.ts)


## Phase 3.81 — Disposable Two-User RLS Harness

- Adds a synthetic PostgreSQL 17 fixture for owner-only listener data, owner spoof rejection, blocked ownership transfer, cross-user update/delete, child-row parent ownership, and active-admin authorization.
- Fixture runs in a transaction and rolls back; the shell runner verifies the schema is removed.
- GitHub Actions executes the contract test and the SQL harness only against its disposable PostgreSQL service.
- **Live RLS remains NOT VERIFIED:** this tests representative policy semantics, not deployed Supabase policies, Storage, Realtime, views, or live Auth configuration.
- [Phase 3.81 harness documentation](docs/PHASE-3.81-TWO-USER-RLS-HARNESS.md) · [SQL fixture](supabase/tests/phase-3.81-two-user-rls.sql)


## Phase 3.82 — Public Catalog, Creator Ownership, and Profile Privacy

- Adds a disposable PostgreSQL fixture for anonymous published-only show/episode visibility, creator-owned drafts, cross-creator isolation, owner spoofing/transfer rejection, and public/private profile access.
- Uses safe public projection views with invoker permissions and verifies fixture rollback in CI.
- Corrects the Phase 3.81 Deno contract assertion discovered by CI; its PostgreSQL integration had already passed.
- **Live RLS remains NOT VERIFIED:** these are synthetic policy semantics, not deployed Supabase policy checks. No production database was queried or changed.
- [Phase 3.82 visibility harness documentation](docs/PHASE-3.82-CATALOG-CREATOR-VISIBILITY.md)


## Phase 3.83 — Storage, Realtime, and RPC Authorization

- Adds disposable checks for private media bucket/path isolation, creator-owned object updates, cross-user upload/read denial, and anonymous denial.
- Exercises the SELECT-policy visibility that governs Realtime database-change subscriptions, plus a SECURITY INVOKER RPC with explicit caller identity and least-privilege EXECUTE grants.
- Confirms cross-user RPC access is rejected and the synthetic fixture rolls back cleanly.
- **Limits:** no Supabase Storage API, Realtime websocket transport/Broadcast authorization, hosted function, or production policy was exercised. Live configuration remains **NOT VERIFIED**; no production database was queried or changed.
- [Phase 3.83 test documentation](docs/PHASE-3.83-STORAGE-REALTIME-RPC.md)


## Phase 3.84 — Staging Authorization Inspection Package

- Adds a catalog-only SQL inventory for relations/RLS, policies, grants, view security, function owners/ACLs/search paths, BYPASSRLS roles, Storage buckets/policies, and Realtime publication membership.
- Adds a staging evidence worksheet and static contract guard. The SQL is explicitly limited to a read-only transaction and rollback; it is not run by CI against any hosted project.
- The Data API exposed-schema allowlist and some Realtime authorization settings require separate Dashboard/controlled inspection and are not inferred from catalog SQL.
- **Live staging inspection has not been run; production authorization remains NOT VERIFIED.** No live database, schema, grants, policies, secrets, or deployment was touched.
- [Phase 3.84 inspection package](docs/PHASE-3.84-STAGING-AUTHORIZATION-INSPECTION.md)


## Phase 3.85 — Security Object Reconciliation

- Reconciles all 30 Phase 3.80 matrix objects against exact-name references in checked-in browser/server source and the committed editorial outbox migration.
- Separates source evidence from migration evidence and live hosted-project truth; 29 objects are source-confirmed and one is migration-confirmed. None is live-verified.
- Adds a gated staging execution checklist for the read-only inventory, two-user positive/negative tests, Storage, Realtime, views/RPCs, and editorial outbox grants.
- Adds a Deno contract test and workflow coverage. No hosted database was queried or changed; staging remains blocked until a dedicated project and approved identity are available.
- [Phase 3.85 reconciliation and staging checklist](docs/PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md)


## Phase 3.86 — Security Contract CI Gate

- Adds scoped push and manual workflow-dispatch triggers to the editorial contract workflow after confirming the previous Phase 3.85 changes had not run that pull-request-only workflow.
- Adds a workflow-trigger contract test and CI coverage.
- Pages deployment success is reported separately and is not treated as security-contract validation.
- Live Supabase authorization remains unverified pending dedicated staging access.
- [Phase 3.86 CI gate](docs/PHASE-3.86-SECURITY-CONTRACT-CI-GATE.md)


## Phase 3.87 — Staging Evidence Readiness

- Adds an ordered, fail-closed handoff for dedicated staging identity/cost checks, read-only inventory, migration review, synthetic two-user authorization tests, and evidence sign-off.
- Records the connected-account discovery boundary: only the known production project was listed; this is not proof about other accounts. Production is not a staging substitute.
- Requires $0 cost, synthetic identities/data, disabled external delivery, credential redaction, and exact project-ref/commit evidence.
- Adds Deno contract coverage to the editorial security workflow. Hosted staging remains **NOT VERIFIED / NOT RUN**; no project was created and no hosted database or production setting was changed.
- [Phase 3.87 staging evidence readiness package](docs/PHASE-3.87-STAGING-EVIDENCE-READINESS.md)


## Phase 3.88 — Staging Project Onboarding and Identity Verification

- Verifies the connected CrowRules Supabase organization is on Pro and the only listed project is the existing production project.
- Documents why a new project in that Pro organization is not zero-cost (additional default compute starts at approximately $10/month) and explicitly blocks creation there.
- Defines the separate Free-organization route, cross-organization active-project quota check, exact $0 cost quote gate, and identity verification sequence.
- Adds Deno contract tests to the editorial security workflow. No organization or project was created; production remains unchanged and hosted security tests remain blocked.
- [Phase 3.88 onboarding and billing gate](docs/PHASE-3.88-STAGING-PROJECT-ONBOARDING.md)


## Phase 3.89 — Security Contract CI Workflow Repair

- Removes the duplicate top-level `push` trigger from the editorial security-contract workflow and retains one canonical `main` push trigger.
- Preserves manual dispatch, the existing pull-request filter, and Phase 3.85–3.88 test steps.
- Adds a workflow structure contract test and explicit Phase 3.89 CI coverage.
- GitHub Actions execution must be observed before tests are reported as passing; hosted staging and production remain untouched.
- [Phase 3.89 workflow repair](docs/PHASE-3.89-CI-WORKFLOW-REPAIR.md)

## Phase 3.91 — CI Failure Analysis and Contract Corrections

- Reviews the manually dispatched workflow run and identifies two independent issues: Phase 3.87 case-sensitive evidence wording assertions and Phase 3.82 catalog visibility expectations.
- Corrects the Phase 3.82 disposable PostgreSQL fixture to distinguish Bob's published show from his unpublished draft and verifies private production notes are excluded from the public catalog view.
- Aligns the Phase 3.82 Deno contract test with the corrected SQL assertions and fixes Phase 3.87 capitalization-sensitive assertions.
- Extends the canonical push path filter through Phases 3.82–3.89 so changes to these security and staging contracts trigger CI.
- Re-run evidence is required before CI readiness can be declared. No hosted Supabase project, production schema, credentials, or notification delivery was changed.


## Phase 3.93 — CrowRules-Only Staging Strategy and Zero-Cost CI Expansion

- Restricts all Supabase account/project verification for this workstream to the connected CrowRules Entertainment organization; the Pro production project remains read-only and is never a staging target.
- Explicitly excludes the Riehle Family account and the unverified project ref `mezfougtbzbiuvthijpx`.
- Keeps hosted staging blocked and prohibits new Supabase projects/branches, hosted migrations, production changes, secrets, Edge Function deployment, and notification delivery.
- Expands the editorial security workflow with a CrowRules-only staging strategy contract test; all database rehearsal remains on disposable PostgreSQL 17 with synthetic data and no hosted Supabase credentials.
- [Phase 3.93 staging strategy](docs/PHASE-3.93-CROWRULES-ONLY-STAGING-STRATEGY.md) · [Contract tests](supabase/tests/phase-3.93-crowrules-only-staging-strategy.test.ts)


## Phase 3.95 — Expanded zero-cost security regression coverage

- Added disposable PostgreSQL adversarial tests for anonymous private-object denial, cross-owner inserts, object-path namespace tampering, and cross-user updates. The fixture uses synthetic identities and rolls back all changes.
- Hosted Supabase and production remain untouched; CI verification is pending.


Phase 3.95 CI follow-up: the anonymous-access SQL assertion now explicitly expects PostgreSQL's permission-denied response. The disposable harness is being rerun; no hosted Supabase environment is involved.

## Phase 3.96 — Phase A Feasibility Reconciliation

- Corrects the staging decision record to preserve the established zero-cost requirement: no project/branch with nonzero or ambiguous cost, no staging in the existing Pro organization, and no provisioning without a separately verified Free organization, exact $0 quote, quota eligibility, and explicit approval.
- Reconciles the failed branch's 199 migration entries against production's 1,736: 197 exact matches, two branch-only entries, and 1,539 production entries absent from the branch. Retained logs do not cover the original November failure window, so the exact failing SQL remains unverified.
- Keeps the failed branch unusable as staging and directs the next work to a synthetic PostgreSQL 17 baseline and CI expansion on `main`. No hosted Supabase resource or production setting was changed.
- [Phase 3.96 feasibility reconciliation](docs/PHASE-3.96-PHASE-A-FEASIBILITY-RECONCILIATION.md)

## Phase 3.97 — Synthetic catalog and collection integrity

- Adds a disposable PostgreSQL 17 fixture linking synthetic `collection_shows.show_id` and `episodes.podcast_id` to the synthetic `podcasts.id` catalog key.
- Tests published-show membership, draft visibility restrictions, collection ownership, duplicate membership, foreign-key rejection, and parent deletion protection.
- Runs only in GitHub Actions disposable PostgreSQL; this is not a production migration and does not assert live column types or policies.
- [Phase 3.97 baseline](docs/PHASE-3.97-SYNTHETIC-CATALOG-BASELINE.md)

## Phase 3.98 — Catalog-backed collection sync

- Adds a disposable PostgreSQL transaction fixture for owner-scoped collection operations against a synthetic published-show catalog.
- Covers ordered add/remove/reorder, rename, revision increments and stale-revision conflicts, exact idempotent retries, idempotency-key payload mismatch, and draft-show rejection.
- Runs only in GitHub Actions disposable PostgreSQL. It is not a production migration and does not assert live Supabase column types, grants, or policies.
- [Phase 3.98 transaction contract](docs/PHASE-3.98-CATALOG-BACKED-COLLECTION-SYNC.md)

## Phase 3.99 — Collection sync conflict recovery

- Adds a pure recovery helper for stale offline membership operations.
- Safely rebases adds/removes against the latest server revision, treating already-satisfied intent as complete.
- Requires explicit review for whole-list reorder, rename, and delete operations.
- Requires a fresh operation ID after a recorded conflict, preserving the server idempotency contract.
- [Phase 3.99 recovery contract](docs/PHASE-3.99-COLLECTION-SYNC-RECOVERY.md)

## Phase 3.100 — Collection sync recovery client integration

- Connects Phase 3.99 safe recovery decisions to the in-memory sync queue.
- Replaces conflicted add/remove operations with fresh-ID operations based on the latest revision.
- Records already-satisfied operations and preserves original conflict context.
- Leaves manual-review and deleted-collection conflicts untouched.
- [Phase 3.100 integration contract](docs/PHASE-3.100-COLLECTION-SYNC-RECOVERY-CLIENT-INTEGRATION.md)

## Phase 3.101 — Listener Studio visual conflict resolution

- Adds a standalone Listener Studio conflict-review prototype with server/local comparison.
- Previews Keep Server, Keep This Device, Merge Memberships, and Cancel choices.
- Preserves original snapshots and requires explicit confirmation before any future sync action.
- Uses synthetic in-memory data only; does not write to Supabase or activate production UI.
- [Phase 3.101 design and safety boundaries](docs/PHASE-3.101-LISTENER-STUDIO-VISUAL-CONFLICT-RESOLUTION.md)
- [Open the standalone prototype source](prototypes/listener-studio-conflict-resolution.html)

## Phase 3.102 — Confirmed conflict-resolution sync integration

- Connects Listener Studio resolution previews to the existing in-memory collection sync client.
- Translates membership decisions into supported sequential add/remove/reorder operations.
- Requires explicit confirmation, fresh operation IDs, and an unchanged server snapshot.
- Atomically replaces the conflicted local queue item and retains resolution history.
- Quarantines conflicts; later queued work is not sent or retried automatically.
- [Phase 3.102 integration and safety boundaries](docs/PHASE-3.102-CONFIRMED-CONFLICT-RESOLUTION-SYNC-INTEGRATION.md)
- [Open the integrated prototype](prototypes/listener-studio-conflict-resolution.html)

## Phase 3.103 — Persistent Listener Studio sync queue

- Adds account-keyed IndexedDB persistence for pending, failed, and conflicted operations.
- Restores interrupted in-flight work as pending with the same idempotency ID.
- Preserves conflict quarantine, acknowledgement IDs, retry metadata, and resolution history.
- Rejects malformed and cross-account snapshots.
- [Phase 3.103 persistence design and limitations](docs/PHASE-3.103-PERSISTENT-LISTENER-SYNC-QUEUE.md)

## Phase 3.104 — Browser IndexedDB safety and multi-tab coordination

- Upgrades the local database schema safely and handles blocked upgrades and version changes without deleting existing queue data.
- Serializes queue sends across same-origin tabs with the Web Locks API; browsers without Web Locks fail closed and do not send.
- Adds CI contract tests for lock contention, unsupported-browser behavior, storage error propagation, and persistence ordering.
- Deno CI does not emulate a browser; actual browser reload and cross-browser validation remain manual.
- [Phase 3.104 browser storage and multi-tab safety](docs/PHASE-3.104-BROWSER-INDEXEDDB-SAFETY.md)


## Phase 3.105 — Authenticated account lifecycle and safe queue recovery

- Requires authenticated account identity before restoring or flushing a persisted queue.
- Pauses and retains queued work on sign-out; another account cannot inherit or send it.
- Preserves malformed/cross-account snapshots for explicit inspection instead of silently overwriting them.
- Adds explicit recovery export and user-invoked discard methods.
- [Phase 3.105 lifecycle and recovery contract](docs/PHASE-3.105-ACCOUNT-LIFECYCLE-RECOVERY.md)

## Phase 3.106 — Real browser persistence and lock validation

- Adds a manual browser harness for real IndexedDB persistence across page reloads, Web Locks contention across tabs, and schema inspection.
- Uses an isolated database and synthetic account only; no Supabase or production Listener Studio connection.
- [Phase 3.106 browser validation guide](docs/PHASE-3.106-REAL-BROWSER-VALIDATION.md)

## Phase 3.107 — Listener Studio integration readiness audit

- Audits the gap between the production Listener Studio and the isolated persistent collection-sync prototypes, including adapter/acknowledgement mismatches, auth lifecycle, conflict persistence, and direct playlist writes.
- Defines blockers, required UI states, implementation sequence, and production acceptance gates. No production integration or Supabase changes.
- [Phase 3.107 integration readiness audit](docs/PHASE-3.107-LISTENER-STUDIO-INTEGRATION-READINESS.md)

## Phase 3.108 — Queue-to-Supabase adapter bridge

- Adds a strict bridge between the persistent queue and user-scoped Supabase repository, including exact acknowledgement IDs, conflict normalization, account checks, and permanent-failure quarantine.
- Synthetic contract tests run in CI; no production Listener Studio or Supabase integration.
- [Phase 3.108 adapter bridge documentation](docs/PHASE-3.108-QUEUE-SUPABASE-ADAPTER-BRIDGE.md)

## Phase 3.109 — Authenticated Listener Sync Orchestrator

- Adds serialized, account-scoped auth lifecycle handling with stale-session race protection and safe queue pause/restore/resume.
- Synthetic tests only; not yet connected to production Listener Studio or live Supabase.
- [Phase 3.109 orchestrator documentation](docs/PHASE-3.109-AUTHENTICATED-SYNC-ORCHESTRATOR.md)

## Phase 3.110 — Listener Studio Sync Runtime

- Composes authenticated account lifecycle, IndexedDB queue persistence, and the Supabase adapter bridge.
- Explicit flush only; synthetic contract tests; not wired into production Listener Studio.
- [Phase 3.110 runtime documentation](docs/PHASE-3.110-LISTENER-STUDIO-SYNC-RUNTIME.md)

## Phase 3.111 — Listener Studio Sync Experience

- Accessible sync status model and standalone synthetic UI prototype.
- Explicit sync gating, conflict review, offline, account mismatch, and recovery states.
- Not connected to production Listener Studio.
- [Phase 3.111 documentation](docs/PHASE-3.111-LISTENER-STUDIO-SYNC-EXPERIENCE.md)


## Phase 3.112 — Listener Studio Sync Recovery Center

- Added a recovery-center prototype for pending, interrupted, conflicted, and failed collection changes, with safe server-revision comparison metadata.
- Added a redacted export summary that excludes account identifiers, credentials, raw conflict data, free-form errors, and private notes. Added an explicit discard-confirmation plan; it never deletes data itself.
- Automatic retries and automatic discards remain disabled. The standalone demo uses synthetic data only and is not connected to Listener Studio or Supabase.
- See [Phase 3.112 documentation](docs/PHASE-3.112-LISTENER-STUDIO-SYNC-RECOVERY-CENTER.md).


## Phase 3.113 — Listener Studio Recovery Integration Blueprint

- Documented the production integration architecture and safe implementation sequence for the Listener Studio Recovery Center.
- Covers verified schema/repository contracts, eliminating direct-write overlap, authentication lifecycle, per-account IndexedDB persistence, Web Locks, redacted recovery UI, and explicit release gates.
- This is a blueprint only: production Listener Studio files, Supabase, and activation remain untouched.
- See [Phase 3.113 blueprint](docs/PHASE-3.113-LISTENER-STUDIO-RECOVERY-INTEGRATION-BLUEPRINT.md).


## Phase 3.114 — Live production schema and repository contract verification

- Performs a targeted, read-only inspection of the connected CrowRules production catalog. Confirms `podcasts.id` is UUID and `podcast_episodes.podcast_id` references it; distinguishes the published episode view from the base table and confirms v5 playlists are episode-based.
- Finds no dedicated Listener Studio show-collection tables, operation ledger, or matching collection-sync RPC in the inspected production schemas/function scan.
- Rechecks RLS policies and ACLs on existing playlist/bookmark tables. Confirms excess `anon` privileges on the v5 playlist tables while their inspected RLS policies still expose only public SELECT to anonymous users; no ACL changes were made.
- Data API exposed-schema settings remain unverified. No SQL writes, migrations, grants, policy changes, Edge Function deployments, or production UI changes were made.
- [Phase 3.114 live schema and repository contract verification](docs/PHASE-3.114-LIVE-SCHEMA-REPOSITORY-CONTRACT-VERIFICATION.md)


## Phase 3.115 — Synthetic Listener Collection Schema and RPC Design

- Adds a disposable-only candidate schema using the verified UUID `podcasts.id` show key, owner-scoped RLS, ordered show membership, optimistic revisions, soft deletion, and an idempotency ledger.
- Adds a SECURITY INVOKER transactional RPC candidate with exact retry handling, stale-revision conflicts, published-only membership, and authenticated-only execution.
- CI runs the contract test and executes the SQL fixture against disposable PostgreSQL. The fixture rolls back; it is not a production migration.
- No hosted Supabase objects, grants, RLS policies, Data API settings, or Listener Studio production code are changed.
- [Phase 3.115 synthetic collection schema and RPC design](docs/PHASE-3.115-SYNTHETIC-COLLECTION-SCHEMA-RPC-DESIGN.md)


## Phase 3.116 — Collection concurrency and idempotency stress tests

- Adds a stress mode for the exact Phase 3.115 candidate RPC fixture and a disposable multi-session PostgreSQL harness.
- Exercises concurrent same-key replay, reconnect retry, same-revision races, owner-scoped key reuse, changed-payload rejection, transaction rollback, and delete/add races.
- No ledger pruning policy is assumed. The harness drops its synthetic schema; production Supabase and Listener Studio remain unchanged.
- [Phase 3.116 stress-test documentation](docs/PHASE-3.116-COLLECTION-CONCURRENCY-STRESS-TESTS.md)


## Phase 3.117 — Candidate RPC adversarial security review

- Corrects a NULL-control-field validation bypass in the synthetic candidate RPC and replaces MD5 request hashing with exact canonical JSONB request comparison.
- Adds strict action-specific payload shapes, a 4 KiB request limit, a 500-item cap, and a dedicated isolated synthetic auth helper rather than replacing shared auth.uid().
- Adds disposable security contract tests. The RPC remains a non-production candidate; no production Supabase or Listener Studio changes.
- [Phase 3.117 security review](docs/PHASE-3.117-RPC-ADVERSARIAL-SECURITY-REVIEW.md)

 
## Phase 3.118 — RPC error handling and API response contract

- Adds a SECURITY INVOKER API wrapper with stable acknowledgement, revision-conflict, and normalized error envelopes.
- Maps SQLSTATEs to safe client codes and retryability flags; raw database messages and details are not returned.
- Adds disposable SQL checks for success, conflict, validation, missing resource, duplicate membership, and unauthenticated access.
- No production Supabase or Listener Studio changes.
- [Phase 3.118 response contract](docs/PHASE-3.118-RPC-ERROR-RESPONSE-CONTRACT.md)

 
## Phase 3.119 — Listener Studio client API envelope preparation

- Extends the queue-to-Supabase bridge to decode the Phase 3.118 API envelope.
- Requires exact server acknowledgement IDs, normalizes conflict snapshots, and separates permanent from retryable API errors.
- Unknown/malformed responses fail closed; database messages are never forwarded into queue state.
- Adds Deno contract tests and a focused GitHub Actions workflow. The prototype is not wired into production Listener Studio.
- [Phase 3.119 client integration preparation](docs/PHASE-3.119-CLIENT-API-ENVELOPE-INTEGRATION.md)

 
## Phase 3.120 — Client-side retry and recovery policy

- Adds bounded exponential backoff with jitter and a capped server retry-after hint.
- Stops ordered queue sends while an operation is waiting for retry; no timers or automatic flushes are introduced.
- Adds explicit retry for exhausted transient failures while preserving the original operation/idempotency ID.
- Permanent failures and conflicts remain outside the transient retry path.
- Adds deterministic CI tests for delay, exhaustion, manual retry, and persistence compatibility.
- [Phase 3.120 retry and recovery policy](docs/PHASE-3.120-CLIENT-RETRY-RECOVERY-POLICY.md)


## Phase 3.121 — Browser offline detection and network recovery

- Adds advisory browser online/offline monitoring and prevents queued operations from being sent while offline.
- Stops subsequent ordered sends after an in-flight request settles if connectivity drops; preserves queued operation IDs and retry metadata.
- Connection restoration only changes the status to online-awaiting-user. A creator must explicitly select Sync now; authentication and Web Locks checks remain in force.
- [Phase 3.121 browser offline recovery](docs/PHASE-3.121-BROWSER-OFFLINE-RECOVERY.md)


## Phase 3.122 — Real browser integration and recovery validation

- Added a manual browser harness combining real browser connectivity events, IndexedDB persistence, explicit user-initiated sync, and Web Locks with synthetic-only data and a fake adapter.
- Added deterministic composition tests and a browser validation procedure for reload persistence, offline/online transitions, explicit sync, and two-tab lock contention.
- [Phase 3.122 validation guide](docs/PHASE-3.122-REAL-BROWSER-INTEGRATION-VALIDATION.md)


## Phase 3.123 — Listener Studio production integration readiness

- Audited current episode-playlist mutation paths against the show-collection sync prototype.
- Confirmed these are different data models; production Listener Studio remains on its existing direct Supabase writes and must not be connected to the candidate show-collection RPC.
- Recorded the required episode-playlist sync contract, single-write-owner cutover, security, migration, and release gates.
- [Phase 3.123 production integration readiness](docs/PHASE-3.123-LISTENER-STUDIO-PRODUCTION-INTEGRATION-READINESS.md)

## Phase 3.124 — Episode Playlist Sync Architecture

- Defines a dedicated sync protocol for Listener Studio's existing episode playlists, preserving episode UUID membership and playlist visibility rather than reusing the separate show-collection model.
- Specifies create, metadata update, add/remove episode, atomic full-list reorder, delete, optimistic revisions, idempotency, ownership, conflict recovery, and single-write-owner cutover.
- Adds contract tests and focused CI coverage. This is a design and boundary-test phase only: no production Listener Studio, Supabase schema, RPC, grants, policies, or data were changed.
- [Phase 3.124 episode-playlist sync architecture](docs/PHASE-3.124-EPISODE-PLAYLIST-SYNC-ARCHITECTURE.md)

## Phase 3.125 — Synthetic Episode Playlist Database Engine

- Adds a disposable PostgreSQL 17 transaction fixture for the existing episode-playlist domain, separate from the earlier show-collection prototype.
- Exercises owner-scoped RLS, episode add/remove, atomic full-list reorder, metadata updates, soft deletion, optimistic revisions, idempotent replay, stale conflicts, and rejection of unpublished episodes and cross-owner writes.
- Adds a dedicated GitHub Actions workflow with synthetic accounts and a disposable database. Playlist creation remains a separately designed dependency; no production Listener Studio or hosted Supabase changes.
- [Phase 3.125 synthetic episode-playlist engine](docs/PHASE-3.125-SYNTHETIC-EPISODE-PLAYLIST-ENGINE.md)


## Phase 3.126 — Playlist creation lifecycle

- Extends the disposable PostgreSQL episode-playlist engine with server-generated playlist IDs and atomic idempotent creation.
- Tests exact replay, operation-ID payload mismatch, and a dependent episode-add using the acknowledged canonical ID.
- No production Supabase or Listener Studio changes.
- [Phase 3.125 synthetic engine and Phase 3.126 extension](docs/PHASE-3.125-SYNTHETIC-EPISODE-PLAYLIST-ENGINE.md)

## Phase 3.127 — Playlist creation dependency queue

- Adds a persisted client dependency coordinator: dependent episode operations stay blocked until playlist creation returns its canonical server UUID.
- Preserves the creation operation ID through retryable outcomes and reload; permanent failures require explicit retry.
- Account mismatch fails closed. Injected store and adapters keep this isolated from production Listener Studio.
- [Phase 3.127 dependency queue](docs/PHASE-3.127-PLAYLIST-CREATION-DEPENDENCY-QUEUE.md)

## Phase 3.128 — IndexedDB persistence and crash recovery

- Adds a dedicated IndexedDB database for pending playlist creation and dependent episode intents.
- Serializes all owner-scoped mutations with Web Locks and reloads the latest snapshot inside the lock; fails closed if locks are unavailable or held by another tab.
- Adds a real-browser synthetic validation page for close/reopen recovery and cross-tab lock contention.
- [Phase 3.128 recovery notes](docs/PHASE-3.128-PLAYLIST-INDEXEDDB-RECOVERY.md)
- [Browser validation page](prototypes/playlist-create-indexeddb-validation.html) (serve via localhost or HTTPS).
## Phase 3.129 — Duplicate-safe playlist queue handoff

- Bridges playlist dependencies into the existing persistent sync queue with per-account Web Lock serialization.
- Deduplicates queued and acknowledged operation IDs, rejects queued ID/payload mismatches, and preserves dependent operation order.
- [Phase 3.129 handoff notes](docs/PHASE-3.129-PLAYLIST-SYNC-HANDOFF.md).

## Phase 3.130 — Full episode-playlist sync integration prototype

- Composes playlist creation, canonical-ID dependent operations, duplicate-safe persistent queue handoff, and explicit online Sync into one injected integration layer.
- Offline, account mismatch, retryable creation, and permanent creation failures fail closed; no automatic flush is introduced.
- Synthetic tests only; real browser IndexedDB/Web Locks checks remain manual. Production Listener Studio and hosted Supabase remain unchanged.
- [Phase 3.130 integration notes](docs/PHASE-3.130-PLAYLIST-FULL-SYNC-INTEGRATION.md).


## Phase 3.131 — Real browser playlist sync validation

- Added `prototypes/playlist-full-sync-browser-validation.html` to exercise actual browser IndexedDB and Web Locks with synthetic IDs and fake server adapters.
- Covers close/reopen recovery, canonical playlist UUID gating, explicit sync, and offline/online gating; includes a two-tab lock contention procedure.
- Serve the `prototypes` directory over localhost or HTTPS and follow [the Phase 3.131 validation guide](docs/PHASE-3.131-REAL-BROWSER-PLAYLIST-SYNC-VALIDATION.md). Manual browser execution is still required; CI only checks the harness contract.
- No production Listener Studio or hosted Supabase integration is performed.

### Phase 3.132 — Browser test report
- The Phase 3.131 browser validation page now captures a local JSON report with browser metadata, single-tab test outcome, manually entered two-tab lock result, and console notes.
- Reports are copied or downloaded only on user action; nothing is uploaded or persisted by the harness.
- Guide: `docs/PHASE-3.132-BROWSER-TEST-REPORT.md`.\n
### Phase 3.133 — Playlist sync reliability
- Rejects duplicate dependent operation IDs when the operation type or payload differs.
- Retries interrupted dependent handoffs on the next explicit Sync, even after playlist creation was acknowledged.
- Exposes explicit playlist-creation retry for permanent failures; no automatic retries or production activation.
- Guide: `docs/PHASE-3.133-PLAYLIST-SYNC-RELIABILITY.md`.


## Phase 3.139 — Playlist Sync Health Dashboard

- Adds a standalone synthetic dashboard for pending, acknowledged, retryable, blocked, and conflicted playlist operations, with browser connectivity hint and sample last-sync status.
- Includes filtering, safe row inspection, sample refresh, and a local JSON diagnostics download.
- Synthetic-only: no live queue adapter, account data, Supabase connection, network request, or production write. Actual browser behavior remains a manual validation step.
- [Phase 3.139 dashboard documentation](docs/PHASE-3.139-PLAYLIST-SYNC-HEALTH-DASHBOARD.md)
- [Open the playlist sync health dashboard](prototypes/playlist-sync-health-dashboard.html)


## Phase 3.140 — Queue Diagnostics & Export

- Adds tested playlist sync error categorization, bounded retry-eligibility guidance, and a privacy-safe support bundle builder.
- The Playlist Sync Health dashboard now shows categorized diagnostics and recent synthetic event history, with a redacted support-bundle download.
- Retry guidance is informational only. No retry execution, live queue adapter, account data, Supabase connection, or production mutation is enabled.
- [Phase 3.140 documentation](docs/PHASE-3.140-QUEUE-DIAGNOSTICS-EXPORT.md)


## Phase 3.141 — Playlist Sync Activity Timeline

- Adds a chronological, allowlisted activity timeline with lifecycle stage summaries, event-type filtering, and text search.
- Timeline references are generated and redacted; unknown events and malformed timestamps are excluded.
- The dashboard remains a synthetic prototype with no live queue, account, or Supabase connection and no retry/mutation actions.
- [Phase 3.141 documentation](docs/PHASE-3.141-PLAYLIST-SYNC-ACTIVITY-TIMELINE.md)


## Phase 3.142 — Playlist Sync Recovery Automation

- Adds a read-only recovery planner for pending operations, bounded transient retries, conflicts, and blocked dependencies.
- Recovery execution contract requires explicit confirmation, fresh owner/revision verification, a stable operation ID, and injected adapters; missing or stale verification fails closed.
- Synthetic-only prototype; no live queue, Listener Studio, or Supabase connection. No automatic retry or production mutation.
- [Phase 3.142 documentation](docs/PHASE-3.142-PLAYLIST-SYNC-RECOVERY-AUTOMATION.md)


## Phase 3.143 — Recovery Center Integration

- Integrates the synthetic playlist recovery planner into the browser-local Conflict Recovery Center with a unified preview, explicit demo approval acknowledgement, and bounded local approval history export.
- Demo approval is not execution. No live queue, network, Listener Studio, or Supabase integration is present.
- [Phase 3.143 documentation](docs/PHASE-3.143-RECOVERY-CENTER-INTEGRATION.md)


## Phase 3.144 — Playlist Recovery Audit Log

- Adds a bounded browser-local audit trail for recovery previews, conflict review, demo approval/decline, local discard, and report export.
- Export is synthetic and allowlisted; no live queue, network, Listener Studio, or Supabase connection.
- [Phase 3.144 documentation](docs/PHASE-3.144-PLAYLIST-RECOVERY-AUDIT.md)


## Phase 3.145 — Recovery Center Search, Filtering & Reporting

- Adds local audit search, event/status filters, inclusive date ranges, activity summaries, and filtered/all JSON exports.
- Uses the synthetic browser-local audit log and the existing privacy-safe export allowlist; no live queue, network, or Supabase integration.
- [Phase 3.145 documentation](docs/PHASE-3.145-RECOVERY-CENTER-SEARCH-REPORTING.md)


## Phase 3.146 — Recovery Center Operational Readiness

- Adds read-only browser capability checks for IndexedDB, Web Locks, secure UUID generation, secure context, local audit storage, storage estimates, and connectivity.
- Reports ready/warning/blocked states with actionable recommendations and approximate storage usage when available.
- Browser readiness is not production approval; no sync execution, network calls, Listener Studio wiring, or Supabase changes are enabled.
- [Phase 3.146 documentation](docs/PHASE-3.146-RECOVERY-CENTER-OPERATIONAL-READINESS.md)


## Phase 3.147 — Recovery Browser Validation & Release Gate

- Adds a standalone synthetic browser harness for IndexedDB persistence, localStorage, Web Locks, secure UUIDs, and storage estimates.
- Includes a manual reload persistence check, guided two-tab lock test, JSON report export, and explicit synthetic-data cleanup.
- Manual browser testing remains required. A passing report is not production approval; no Listener Studio or Supabase integration is enabled.
- [Phase 3.147 documentation](docs/PHASE-3.147-RECOVERY-BROWSER-VALIDATION.md)
- [Open the recovery browser validation harness](prototypes/playlist-recovery-browser-validation.html)


## Phase 3.148 — Listener Studio episode-playlist integration boundary

- [Phase 3.148 integration boundary](docs/PHASE-3.148-LISTENER-STUDIO-INTEGRATION-BOUNDARY.md) — re-verified six live episode-playlist write paths, action mapping, safe adapter contract, auth/idempotency/revision requirements, default-OFF cutover, and production NO-GO gates. The pure prototype is `prototypes/episode-playlist-sync-boundary.js`; it does not connect to Supabase or modify Listener Studio.


## Phase 3.149 — Episode playlist server contract

- [Phase 3.149 server contract](docs/PHASE-3.149-EPISODE-PLAYLIST-SERVER-CONTRACT.md) — canonical snake_case request/response, JWT-derived ownership, atomic revisions/reorder, idempotency ledger, tombstones, rate limits, RLS/grants, concurrency and rollback acceptance matrix. Design only; no production server changes.


## Phase 3.150 — Disposable PostgreSQL transaction engine

- [Phase 3.150 transaction engine](docs/PHASE-3.150-DISPOSABLE-POSTGRES-TRANSACTION-ENGINE.md) — isolated synthetic PostgreSQL implementation of canonical episode-playlist transactions. No production integration or database changes.


## Phase 3.151 — Concurrent Transaction & Failure Testing

- [Phase 3.151 concurrency tests](docs/PHASE-3.151-CONCURRENT-TRANSACTIONS.md) — separate PostgreSQL sessions verify duplicate request serialization, competing revision conflicts, atomic rollback, and synthetic owner isolation. No production integration.


## Phase 3.152 — Playlist Transaction Stress & Recovery

- [Phase 3.152 test plan](docs/PHASE-3.152-TRANSACTION-STRESS-RECOVERY.md) — disposable PostgreSQL stress tests cover eight 16-session revision races, a 12-session idempotency replay burst, forced backend termination before commit, rollback verification, and retry recovery. Synthetic-only; no production integration.


## Phase 3.153 — Playlist Sync Adversarial Contract

- [Phase 3.153 test plan](docs/PHASE-3.153-ADVERSARIAL-CONTRACT.md) — disposable PostgreSQL checks malformed action names, revisions, UUIDs, exact payload keys, reorder membership, invalid-request atomicity, and altered idempotency replays. Production remains untouched.


## Phase 3.154 — Playlist Sync Protocol Fuzzing

- [Phase 3.154 test plan](docs/PHASE-3.154-PROTOCOL-FUZZ-COMPATIBILITY.md) — strict protocol-v1 request/response compatibility, all six actions, deterministic malformed-input corpus, conflict snapshot validation, and single-attempt uncertain transport behavior. Synthetic-only; no production integration.


## Phase 3.155 — Playlist Server Contract Hardening

- [Phase 3.155 contract hardening](docs/PHASE-3.155-SERVER-CONTRACT-HARDENING.md) — disposable PostgreSQL checks for owner-scoped idempotency, delete replay/tombstones, no-op revisions, and reorder invariants. Synthetic-only; no production integration.
- [Phase 3.156 release readiness](docs/PHASE-3.156-PLAYLIST-SYNC-RELEASE-READINESS.md) — fixes required metadata-field validation and records the formal NO-GO decision plus outstanding production/browser gates.
- [Phase 3.157 production read-only inventory](docs/PHASE-3.157-PRODUCTION-READ-ONLY-PLAYLIST-SECURITY-INVENTORY.md) — maps deployed playlist schema generations, RLS, FK cascades, broad anon grants, RPC gap, and project-wide security-advisor findings. Catalog-only; no production writes.
- [Phase 3.158 Listener Studio production playlist mapping](docs/PHASE-3.158-LISTENER-STUDIO-PRODUCTION-PLAYLIST-MAPPING.md) — confirms the exact v5 parent/membership tables and maps all six live write paths, RLS, grants, cascades, and non-atomic reorder. Source-contract tests only; no production changes.
- [Phase 3.159 v5 playlist migration design](docs/PHASE-3.159-V5-PLAYLIST-MIGRATION-DESIGN.md) — proposes additive revisions/tombstones, a private owner-scoped idempotency ledger, tombstone-aware RLS, and a reviewed least-privilege grant plan. Includes disposable PostgreSQL migration rehearsal; no hosted migration.
- [Phase 3.160 v5 playlist server engine](docs/PHASE-3.160-V5-PLAYLIST-SERVER-ENGINE.md) — implements all six episode-playlist actions as a SECURITY INVOKER disposable PostgreSQL prototype using the confirmed v5 table shape, private idempotency ledger, revisions, conflicts, and tombstones. Not deployed to hosted Supabase.
- [Phase 3.161 v5 concurrency and adversarial testing](docs/PHASE-3.161-V5-CONCURRENCY-ADVERSARIAL-TESTING.md) — tests concurrent revision races, 12-way idempotent replay, owner-scoped operation-key reuse, delete/update races, injected rollback and retry, and the 500-item capacity boundary using disposable PostgreSQL 17 only.
- [Phase 3.162 Listener Studio adapter readiness](docs/PHASE-3.162-LISTENER-STUDIO-ADAPTER-READINESS.md) — hardens queued-operation account binding, validates acknowledgements/conflicts and server UUID handoff, and verifies all six existing UI actions while keeping the new adapter disconnected from production.
- [Phase 3.163 Listener Studio integration simulation](docs/PHASE-3.163-LISTENER-STUDIO-INTEGRATION-SIMULATION.md) — a local synthetic browser simulation for all six playlist actions, queued revision chaining, account switching, conflict review, reload persistence, and lost-response idempotent recovery.
- [Phase 3.164 browser validation](docs/PHASE-3.164-BROWSER-VALIDATION.md) — browser capability checks, reload-persistence verification, guided two-tab Web Locks/BroadcastChannel testing, manual scenario checklist, and downloadable local JSON report.
- [Phase 3.165 Playwright browser end-to-end testing](docs/PHASE-3.165-PLAYWRIGHT-E2E.md) — automated Chromium tests for reload recovery, account-switch blocking, lost-response idempotency, stale-revision conflict review, mobile viewport smoke checks, and two-tab Web Locks contention.
- [Phase 3.166 cross-browser and accessibility validation](docs/PHASE-3.166-CROSS-BROWSER-ACCESSIBILITY.md) — Chromium, Firefox, and WebKit test matrix, axe-core WCAG 2.1 A/AA scans, keyboard focus checks, and accessible live status announcements.
- [Phase 3.167 device and assistive-technology readiness](docs/PHASE-3.167-DEVICE-ACCESSIBILITY-READINESS.md) — manual Android/iOS, TalkBack/VoiceOver/NVDA, keyboard, touch, orientation, zoom, and evidence checklist with downloadable tester-reported JSON; no production connections.
- [Phase 3.168 manual evidence review and release gate](docs/PHASE-3.168-MANUAL-EVIDENCE-REVIEW.md) — local import/review of Phase 3.164 and 3.167 JSON evidence, completeness findings, reviewer notes, and staging-review gate; no production connections.
- [Phase 3.169 staging environment preparation](docs/PHASE-3.169-STAGING-ENVIRONMENT-PREPARATION.md) — 23-item isolation, schema/RPC, Auth/RLS, synchronization, and recovery checklist with exportable evidence; no staging backend provisioned and no production changes.
- [Phase 3.170 staging backend contract verification](docs/PHASE-3.170-STAGING-BACKEND-CONTRACT-VERIFICATION.md) — read-only PostgreSQL catalog evidence query for playlist tables, columns, constraints, RLS, grants, and candidate RPCs; production catalog inspection timed out and remains unverified.
- [Phase 3.173 security and request validation](docs/PHASE-3.173-SECURITY-REQUEST-VALIDATION.md) — disposable PostgreSQL request allowlists, malformed-input checks, anonymous denial, and owner isolation.
- [Phase 3.174 client contract compatibility](docs/PHASE-3.174-CLIENT-CONTRACT-COMPATIBILITY.md) — flat six-action request envelope, canonical acknowledgements/conflicts, account binding, and no-retry uncertainty behavior.


## Phase 3.183 — Queue Dashboard Data Integration Readiness

- Adds an explicitly injected, read-only queue dashboard source contract with lifecycle-derived account identity, cross-account response rejection, privacy minimization, and default-OFF feature gating.
- Adds synthetic contract tests for signed-out lock, identity binding, owner mismatch, read-only capability, malformed responses, privacy filtering, and sign-out.
- No Supabase client, network transport, Listener Studio integration, production data, schema changes, or production activation. A separate staging project and explicit approval remain mandatory.
- [Phase 3.183 integration readiness](docs/PHASE-3.183-QUEUE-DASHBOARD-DATA-INTEGRATION-READINESS.md).


## Phase 3.184 — Server-Authoritative Queue Read Contract

- Defines a framework-neutral authenticated read endpoint contract: verify bearer token, derive principal from verified JWT `sub`, reject caller owner filters, enforce bounded pagination, and return a strict privacy-minimized allowlist.
- Synthetic tests use injected verifier and read-function doubles; no live Supabase client, endpoint, schema, RLS, grants, or production data is touched.
- A separate staging project and explicit approval remain required before deployment or integration.
- [Phase 3.184 server read contract](docs/PHASE-3.184-QUEUE-SERVER-READ-CONTRACT.md).


## Phase 3.185 — Queue RLS Isolation Tests

- Adds a disposable PostgreSQL 16 CI test for owner-scoped SELECT, cross-account isolation, anonymous denial, and authenticated write denial.
- Test fixture uses a local `auth.uid()` shim and rolls back all schema/data changes. It is not a Supabase deployment or proof of production policy state.
- No connected Supabase project, staging database, production data, or paid infrastructure is used.
- [Phase 3.185 RLS isolation test notes](docs/PHASE-3.185-QUEUE-RLS-ISOLATION-TESTS.md).


## Phase 3.186 — Supabase Queue Integration Gate

- Documents staging-only prerequisites and a security acceptance matrix before any live queue read integration.
- Production is explicitly blocked; the only connected Supabase project is production and is not used.
- No database, Auth, RLS, grants, Edge Function, or production changes are performed.
- [Supabase queue integration gate](docs/PHASE-3.186-SUPABASE-QUEUE-INTEGRATION-GATE.md).

## Phase 3.187 — Queue Staging Harness & Environment Guard

- Added an isolated harness that rejects production targets, mismatched Supabase URLs, privileged credential properties, enabled writes, and live integration.
- Synthetic contract cases run only through an injected adapter; the harness creates no Supabase client and performs no network or database requests.
- [Phase 3.187 Queue Staging Harness](docs/PHASE-3.187-QUEUE-STAGING-HARNESS.md) — implementation scope, automated checks, and staging prerequisites.

## Phase 3.188 — Queue Regression Test Repair

- Updated Phase 3.177 lifecycle test expectations for the full queue status map, including `discarded`.
- Updated the Phase 3.110 fake sync store to satisfy the IndexedDB store lifecycle contract with `close()`.
- Test-only changes; no runtime behavior or Supabase environment was modified. See [Phase 3.188 repair notes](docs/PHASE-3.188-QUEUE-REGRESSION-TEST-REPAIR.md).

## Phase 3.189 — Deterministic Retry Regression Repair

- Stabilized the Phase 3.51 collection sync retry test with an injected fake clock and deterministic jitter, advancing time to each retry boundary before asserting the exponential delay and cap.
- Test-only repair; production sync behavior and all Supabase environments remain unchanged.
- [Phase 3.189 repair notes](docs/PHASE-3.189-DETERMINISTIC-RETRY-REGRESSION-REPAIR.md).

## Phase 3.190 — Clean CI Baseline & Staging Readiness

- Confirmed the full regression sweep and Pages deployment passed on the Phase 3.189 repair commit.
- Recorded the current staging prerequisites and explicit blockers: no separate staging Supabase project, no live JWT/PostgREST integration, and no staging RLS/rate-limit/secret-scan evidence.
- CI success is not represented as production or live staging validation. Queue feature gate remains OFF; production is excluded.
- [Phase 3.190 CI baseline and staging readiness assessment](docs/PHASE-3.190-CI-BASELINE-STAGING-READINESS.md).

## Phase 3.191 — Static Queue Security Audit

- Added a CI source audit for high-confidence embedded-secret patterns, production project references in queue runtime, synthetic-path network access, disabled feature gates, read-only adapter capabilities, and staging fail-closed settings.
- Static scan only: it does not inspect Git history, Actions secrets, deployment variables, generated bundles, external dependencies, or live Supabase security state.
- No Supabase connection or production changes. Queue feature gate remains OFF.
- [Phase 3.191 Static Queue Security Audit](docs/PHASE-3.191-STATIC-QUEUE-SECURITY-AUDIT.md).

## Phase 3.192 — Queue Integration Boundary Audit

- Confirmed production Listener Studio remains on its existing direct playlist writer; no queue prototype is wired into the page.
- Added boundary tests for Auth identity requirements, default-off lifecycle, sign-out lock, lifecycle-derived read identity, cross-account rejection, and production separation.
- Removed the offline queue's direct `retryUncertain` shortcut; uncertain operations must remain paused until authoritative reconciliation.
- Integration blockers: Listener Studio currently binds its page state from `session.user` / `getSession()`, not `auth.getUser()`; an older disconnected prototype sync coordinator still has automatic retry behavior and is not ready for production wiring.
- [Phase 3.192 Queue Integration Boundary Audit](docs/PHASE-3.192-QUEUE-INTEGRATION-BOUNDARY-AUDIT.md).
- No Supabase connection or production changes. Feature gate remains OFF.

## Phase 3.193 — Trusted Auth Identity Bridge

- Added an injectable bridge that binds queue lifecycle identity only from `supabase.auth.getUser()`, ignores callback session payloads, defers verification outside the Auth callback lock, serializes verification generations, and locks immediately on sign-out.
- Added Deno tests for Auth failure, malformed/missing users, account changes, stale verification, unsubscribe, and token non-exposure.
- Prototype only: not imported by Listener Studio. No Supabase project or production resources were contacted or changed; queue sync remains disabled.
- [Phase 3.193 Trusted Auth Identity Bridge](docs/PHASE-3.193-TRUSTED-AUTH-IDENTITY-BRIDGE.md).

## Phase 3.194 — Auth Lifecycle Simulation

- Added isolated simulations for expired/missing sessions, token refresh, account switching, independent tabs, verification network failures, sign-out during pending verification, reload re-verification, and rapid auth events.
- Tests use synthetic Auth/lifecycle mocks only. They do not represent real-browser or live Supabase integration tests.
- Listener Studio remains unchanged; no production Supabase resources or data were accessed or modified. Queue sync remains disabled.
- [Phase 3.194 Auth Lifecycle Simulation](docs/PHASE-3.194-AUTH-LIFECYCLE-SIMULATION.md).

## Phase 3.195 — Auth Bridge Security Audit

- Closed a stale lifecycle-bind failure path: rejected binds now trigger lifecycle sign-out cleanup even when the verification generation has become stale.
- Added regression tests for partial bind failure, sign-out during pending bind, malformed lifecycle inputs, and the disabled synchronization gate.
- The bridge remains a prototype. Its `verified: true` lifecycle assertion must stay behind a private trust boundary; real Supabase/browser semantics remain unverified.
- No production Supabase resources were accessed or changed. Listener Studio and its direct playlist writer remain unchanged; queue sync stays disabled.
- [Phase 3.195 Auth Bridge Security Audit](docs/PHASE-3.195-AUTH-BRIDGE-SECURITY-AUDIT.md).

## Phase 3.196 — Private Identity Trust Boundary

- Added a trusted session composition root that keeps the lifecycle, verified identity setter, and bridge adapter inside a closure.
- The public session API exposes lifecycle status and aggregate diagnostics but no identity setter, lifecycle object, or identity sink.
- Added tests for inaccessible identity mutation, Auth callback payload spoofing, sign-out, malformed identity, and the disabled sync gate; CI also reruns Phase 3.195 race regressions.
- This is a module encapsulation boundary, not protection from arbitrary same-origin script execution or compromised dependencies. Listener Studio remains unchanged; production Supabase is untouched and queue sync remains disabled.
- [Phase 3.196 Private Identity Trust Boundary](docs/PHASE-3.196-PRIVATE-IDENTITY-TRUST-BOUNDARY.md).

## Phase 3.201 — Cross-Tab Authentication Lifecycle and Session Isolation

- Added a BroadcastChannel invalidation coordinator that sends event signals only—never user IDs, sessions, or tokens—and locks each tab before independently re-verifying through its own Auth `getUser()`.
- Added real-browser coverage for cross-tab sign-out, account switching, forged identity/token payloads, and expired-session locking in Chromium, Firefox, and WebKit.
- The Auth provider is synthetic and localStorage-backed; this is not a live Supabase Auth or production Listener Studio test. No production resources were accessed or changed; queue synchronization remains disabled.
- [Phase 3.201 Cross-Tab Authentication Lifecycle](docs/PHASE-3.201-CROSS-TAB-AUTH-LIFECYCLE.md).

## Phase 3.202 — Authentication Race Conditions and Recovery

- Added cross-browser race tests for delayed verification after sign-out, rapid account switching, temporary Auth failure/recovery, and fresh-runtime reload verification.
- Tests run in Chromium, Firefox, and WebKit with synthetic Auth providers only. They are not live Supabase or production Listener Studio validation.
- No production resources or user data were accessed or changed; queue synchronization remains disabled.
- [Phase 3.202 Authentication Race Conditions and Recovery](docs/PHASE-3.202-AUTH-RACE-RECOVERY.md).


## Phase 3.203 — Authentication Recovery Resilience

- Adds an isolated bounded retry/backoff coordinator with escalating delays, duplicate-failure coalescing, recovery cancellation, and stop cleanup. It carries no identity/session data and is not yet wired into Listener Studio or the authenticated queue runtime.
- Adds deterministic scheduler tests and Chromium/Firefox/WebKit synthetic-browser coverage for repeated Auth failures, locked diagnostics, and fresh identity verification before recovery.
- A follow-up Phase 3.201 run passed in Chromium, Firefox, and WebKit after an earlier Firefox account-switch timeout; repeatability remains monitored. Phase 3.203 does not claim to fix the earlier cross-tab issue. No production Supabase resources or Listener Studio code were changed; queue synchronization remains disabled.
- [Phase 3.203 Authentication Recovery Resilience](docs/PHASE-3.203-AUTH-RECOVERY-RESILIENCE.md).

## Phase 3.204 — Combined Authentication Recovery and Cross-Tab Regression

- Adds an isolated two-tab browser regression composing the authenticated queue runtime, cross-tab invalidation coordinator, and bounded recovery helper.
- Covers sign-out locking, account switching, transient verification failure, bounded recovery signaling, independent authoritative identity re-verification, and forged identity/token fields.
- Uses synthetic Auth providers and synthetic accounts in Chromium, Firefox, and WebKit. It does not contact Supabase, integrate Listener Studio, enable queue synchronization, or alter production resources.
- [Phase 3.204 Combined Authentication Recovery and Cross-Tab Regression](docs/PHASE-3.204-COMBINED-AUTH-RECOVERY-CROSS-TAB.md).

## Phase 3.205 — Authentication Lifecycle Integration-Readiness Audit
- Reviewed the private-identity runtime, cross-tab invalidation, bounded recovery, and combined browser harness. Identified lifecycle-composition and asynchronous error-handling prerequisites; integration is not approved.
- [Phase 3.205 audit](docs/PHASE-3.205-AUTH-LIFECYCLE-INTEGRATION-READINESS.md) — findings, blockers, validation boundaries, and next isolated step.

## Phase 3.206 — Isolated Authentication Lifecycle Adapter
- Added one composition owner for Auth verification, cross-tab invalidation, bounded recovery, diagnostics error handling, and teardown. Queue synchronization is hard-disabled.
- [Phase 3.206 documentation](docs/PHASE-3.206-AUTHENTICATED-LIFECYCLE.md) — composition contract, synthetic tests, limitations, and safety boundary.


## Phase 3.207 — Authenticated Lifecycle Real-Browser Validation

- Added Chromium, Firefox, and WebKit two-tab browser coverage for the Phase 3.206 composed lifecycle adapter, including account switching, bounded Auth retry, storage fail-closed behavior, forged broadcast payloads, and teardown.
- Uses synthetic Auth/session/queue dependencies only. This validates browser execution of the prototype, not live Supabase, production Listener Studio, physical devices, or assistive technology.
- The recurring Firefox timeout in the legacy Phase 3.201 test remains separately tracked; Phase 3.207 does not claim to resolve it.
- [Phase 3.207 browser validation](docs/PHASE-3.207-AUTHENTICATED-LIFECYCLE-BROWSER-VALIDATION.md).


## Phase 3.209 — Listener Studio Authentication Integration-Boundary Audit

- Confirmed the Phase 3.206–3.207 composed lifecycle adapter remains disconnected from production Listener Studio.
- Static review found that production page activation currently uses the Auth callback/session user object and startup `getSession()` fallback rather than independently verifying identity through `getUser()`.
- Identified a race-hardening gap: the generation check occurs after `refresh()`, while `refresh()` itself mutates shared account state and renders before returning. A delayed prior-account refresh therefore needs explicit fencing in an isolated application harness.
- Sign-out hides the app but does not immediately clear every module-level collection.
- [Phase 3.209 audit](docs/PHASE-3.209-LISTENER-STUDIO-AUTH-INTEGRATION-BOUNDARY-AUDIT.md) records findings, required synthetic race tests, and validation limits. No production code or Supabase configuration was changed; queue synchronization remains disabled.
