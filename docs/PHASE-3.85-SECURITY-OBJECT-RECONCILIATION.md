# Phase 3.85 — Security object reconciliation and staging execution checklist

**Status: repository evidence reconciled; live staging and production authorization remain NOT VERIFIED.**

## Evidence rules

This reconciliation distinguishes evidence in committed source from live database truth:

- **SOURCE_CONFIRMED** — an exact object name is referenced by checked-in browser/server application code. This proves the code attempts to use the object, not that the object exists or has safe grants/policies in a hosted project.
- **MIGRATION_CONFIRMED** — an exact object definition or security configuration is present in a committed migration. This proves repository intent only; it does not prove deployment.
- **TEST_FIXTURE_ONLY** — an object exists only in synthetic test fixtures.
- **NOT_IN_REPO** — no matching source or migration was found in the inspected repository.
- **UNKNOWN_LIVE** — every listed object remains unverified in any hosted database until the Phase 3.84 read-only inventory is run against an approved staging project.

The 30 objects below are carried forward from the Phase 3.80 acceptance matrix. The source file column records direct exact-name matches from the current `main` browser sources, not an inference about backend permissions.

## Object-by-object inventory

| Object | Repository evidence | Evidence source | Required staging verification |
|---|---|---|---|
| `podcasts` | SOURCE_CONFIRMED | `assets/js/discover.js`, `assets/js/episode-detail.js`, `assets/js/home-catalog.js`, `assets/js/search-results.js`, `assets/js/listener-studio.js`, `assets/js/creator-workspace.js` | Relation/type, exposed schema, grants, RLS, policies; anonymous published-only SELECT |
| `podcast_public_episodes` | SOURCE_CONFIRMED | `assets/js/discover.js`, `assets/js/episode-detail.js`, `assets/js/home-catalog.js`, `assets/js/search-results.js`, `assets/js/listener-studio.js` | Relation/view type, security_invoker, grants, published-only visibility and private-column projection |
| `podcast_episodes` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js`; migration references it as a trigger source | Creator/show ownership, RLS, grants, editorial worker access |
| `podcast_creators` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js` | Owner/admin boundary, public projection separation, grants and RLS |
| `cr_podcast_profiles_v5` | SOURCE_CONFIRMED | `assets/js/listener-studio.js`, `assets/js/creator-workspace.js`, `assets/js/circle.js`, `assets/js/community.js`, `assets/js/notifications.js`, `assets/js/listener-profile.js` | Public/private profile visibility, owner-only private fields, policies and grants |
| `cr_podcast_follows_65` | SOURCE_CONFIRMED | `assets/js/discover.js`, `assets/js/listener-studio.js` | Follower identity binding, edge privacy, insert/delete owner rules |
| `cr_podcast_user_follows_v5` | SOURCE_CONFIRMED | `assets/js/community.js`, `assets/js/listener-profile.js` | Follower identity binding, cross-user edge isolation |
| `cr_listener_history_652` | SOURCE_CONFIRMED | `assets/js/discover.js`, `assets/js/listener-studio.js` | Owner-only CRUD, forged user_id and cross-user upsert denial |
| `cr_podcast_playback_progress` | SOURCE_CONFIRMED | `assets/js/listener-studio.js` | Owner-only read/write and user_id immutability |
| `cr_podcast_playlists_v5` | SOURCE_CONFIRMED | `assets/js/listener-studio.js` | Parent owner policies, private playlist enumeration denial |
| `cr_podcast_playlist_items_v5` | SOURCE_CONFIRMED | `assets/js/listener-studio.js` | Parent-child ownership enforcement; guessed/foreign playlist ID denial |
| `crp_podcast_rankings` | SOURCE_CONFIRMED | `assets/js/discover.js`, `assets/js/listener-studio.js` | View/table type, security_invoker, aggregate-only public projection, no client writes |
| `cr_podcast_user_achievements_v5` | SOURCE_CONFIRMED | `assets/js/listener-profile.js` | Public earned-only read; award writes restricted to trusted backend/admin |
| `cr_podcast_social_notifications_v5` | SOURCE_CONFIRMED | `assets/js/notifications.js` | Recipient-only read/update-as-read; prevent caller-created or retargeted rows |
| `podcast_community_circles` | SOURCE_CONFIRMED | `assets/js/circles.js`, `assets/js/circle.js` | Public/private circle visibility and authorized moderator boundary |
| `podcast_community_circle_members` | SOURCE_CONFIRMED | `assets/js/circles.js`, `assets/js/circle.js` | Self-membership rules; prevent member spoofing and role escalation |
| `podcast_community_circle_posts` | SOURCE_CONFIRMED | `assets/js/circle.js` | Circle visibility, member read access, author-only mutation |
| `podcast_community_circle_replies` | SOURCE_CONFIRMED | `assets/js/circle.js` | Parent post/circle authorization and author-only mutation |
| `podcast_community_circle_events` | SOURCE_CONFIRMED | `assets/js/circle.js` | Circle visibility and event-manager write permissions |
| `podcast_community_circle_event_rsvps` | SOURCE_CONFIRMED | `assets/js/circle.js` | RSVP user_id bound to auth.uid(); event/circle membership constraints |
| `podcast_episode_editorial_reviews` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js`; referenced by committed outbox migration | Creator submission scope, active reviewer/admin authorization, transition integrity |
| `podcast_distribution_status` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js` | Owned-show access, trusted status changes, actor identity checks |
| `podcast_distribution_events` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js` | Owned-show read, append-only event history, trusted updated_by |
| `cr_podcast_admin_audit` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js` | Private admin-only read; trusted immutable audit writes |
| `cr_admins` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js`, `assets/js/notification-operations.js` | Active admin lookup must be server-authorized; no public directory exposure |
| `cr_creator_notification_preferences` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js` | Preference owner-only read/update; worker minimum access |
| `podcast_creator_notifications` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js`; migration adds an idempotency index | Recipient-only inbox; trusted worker inserts; no recipient spoofing |
| `cr_creator_media_assets_62` | SOURCE_CONFIRMED | `assets/js/creator-workspace.js` | Owner/show-scoped metadata and Storage object path enforcement |
| `podcast_episode_comments` | SOURCE_CONFIRMED | `assets/js/episode-detail.js`, `assets/js/creator-workspace.js` | Public published-comment read only; authenticated author identity and moderation boundary |
| `podcast_editorial_notification_outbox` | MIGRATION_CONFIRMED | `supabase/migrations/20261207000100_podcast_editorial_notification_outbox.sql` | Confirm migration deployed only in staging; RLS enabled, anon/authenticated revoked, service_role grants, trigger/function owner, SECURITY DEFINER search_path and EXECUTE ACL |

**Inventory result:** 29 SOURCE_CONFIRMED objects and 1 MIGRATION_CONFIRMED object. None of these classifications is a live database verification. The outbox migration is the only committed migration found that directly defines a listed matrix object; other source references must not be treated as proof of schema definitions.

## Cross-cutting surfaces not represented by a single matrix row

| Surface | Repository evidence | Live status | Staging acceptance |
|---|---|---|---|
| Data API exposed-schema allowlist | Dashboard-only setting; not authoritatively represented by browser source | UNKNOWN_LIVE | Capture the exact allowlist and ensure only intended schemas are exposed |
| Storage buckets and object policies | Synthetic Phase 3.83 fixture and Phase 3.84 inventory query | UNKNOWN_LIVE | Verify bucket visibility, path ownership, SELECT/INSERT/UPDATE/DELETE and overwrite semantics using Supabase Storage API |
| Realtime publication and authorization | Synthetic Phase 3.83 fixture and Phase 3.84 inventory query | UNKNOWN_LIVE | Verify publication membership, RLS visibility, private channel/Broadcast authorization independently |
| Views and RPC functions | Source references plus the one committed migration; not a complete schema snapshot | UNKNOWN_LIVE | Inspect definitions, security_invoker, SECURITY DEFINER, fixed search_path, owner and EXECUTE grants |
| Auth roles and BYPASSRLS | Phase 3.84 read-only catalog inventory | UNKNOWN_LIVE | Verify exact role attributes and effective privileges |

## Staging execution checklist

### Gate 0 — environment and evidence readiness
- [ ] Identify a dedicated staging project in the Supabase Dashboard.
- [ ] Record its exact project ref and PostgreSQL version.
- [ ] Independently confirm the ref is not production `cevylpnoexugwgygvtgu`.
- [ ] Confirm the inspection identity has sufficient catalog visibility without using a browser service key.
- [ ] Confirm synthetic test users and records can be created in staging.
- [ ] If project identity, permissions, or schema contract is ambiguous, STOP. Do not substitute production.

### Gate 1 — read-only inventory
- [ ] Run `supabase/tests/phase-3.84-read-only-staging-inventory.sql` in the approved staging SQL editor.
- [ ] Verify the transaction is read-only and ends with rollback.
- [ ] Save query outputs and timestamp in the Phase 3.84 worksheet; redact user data and all credentials.
- [ ] Capture Data API exposed-schema settings separately in Dashboard.
- [ ] For each matrix object, record exact live name, relation type, owner, RLS/FORCE RLS, grants, policies and dependencies.
- [ ] Mark absent, renamed, inaccessible or ambiguous objects explicitly; do not silently omit them.

### Gate 2 — positive and negative authorization tests
- [ ] Anonymous user: published/public catalog succeeds; draft/private rows and fields are denied or absent.
- [ ] User A: own listener history, progress, playlists, profile-private fields and notifications behave as specified.
- [ ] User B: attempts to read/update/delete User A rows by known UUID, filters and URL substitutions are denied or return no rows.
- [ ] Forged INSERT and UPSERT: supplying another user's owner/recipient/author ID is rejected.
- [ ] Ownership transfer: UPDATE changing owner, parent, recipient or author identity is rejected.
- [ ] Parent-child: User B cannot attach child rows to User A's playlist, circle, post, event or show.
- [ ] Circle access: private circle reads and writes require current membership; ordinary members cannot assign privileged roles.
- [ ] Admin: active admin succeeds only on intended privileged operations; ordinary user, anonymous user and revoked admin fail.
- [ ] Storage: own object path works; foreign/guessed path fails; test overwrite requires the intended INSERT/SELECT/UPDATE combination.
- [ ] Realtime: User A receives only authorized rows/events; User B cannot subscribe to A's private rows; test private Broadcast authorization separately.
- [ ] Views/RPC: inspect direct view and function access, including altered arguments and cross-user IDs; verify SECURITY INVOKER/DEFINER behavior and least-privilege EXECUTE.
- [ ] Editorial outbox: verify no anon/authenticated access, service-role-only operations, trigger source, function owner, search_path and revoked PUBLIC/anon/authenticated EXECUTE.

### Gate 3 — pass/fail and evidence
A test passes only when the intended positive operation succeeds and the paired unauthorized operation is denied for the intended authorization reason. A zero-row UPDATE alone is not proof: verify the owner control succeeds, record affected-row counts and capture the relevant policy/grant evidence.

For every case record: object, project ref, timestamp, role, auth subject (synthetic UUID only), request/SQL, expected result, actual result, SQLSTATE/API response, affected row count, relevant policy/grant, and PASS/FAIL/NOT RUN. Any missing evidence is NOT VERIFIED.

### Stop and rollback conditions
- Stop on project identity mismatch, unexpected schema drift, insufficient catalog visibility, unknown object semantics, or any query that is not read-only during inventory.
- Stop if a test would touch real user data, send notifications, invoke external delivery, or require a production credential.
- Use synthetic records only. Roll back test transactions and verify fixtures are removed.
- Remediate only in staging after reviewing the exact schema and authorization model; rerun all positive and negative cases after each change.
- Do not deploy migrations, change production grants/policies/secrets, deploy Edge Functions, enable live delivery, or activate features without separate explicit approval.

## Decision

**Repository reconciliation complete. Staging execution BLOCKED pending a dedicated staging project and approved identity. Production authorization remains NOT VERIFIED.** No hosted database was queried or changed in this phase.
