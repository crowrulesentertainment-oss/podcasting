# Phase 2.40 — User-Facing Site Experience Integration

**Status:** Candidate implementation complete; desktop/mobile browser suite passed on the parent candidate commit (84 tests).
**Branch:** `podcasting-2027`
**Production impact:** None. No production schema, Auth, RLS, Storage, Edge Function, or feature-flag changes.

## Integrated experiences

- **Discover:** show-specific episode filtering, category filtering, search across show/episode fields, and clear filters. Public queries use explicit safe projections.
- **Listener Studio:** browser-local saved library, playlists, queue, recently played history, playback speed, sleep timer, and automatic queue advancement. Playback URLs are resolved by the existing `podcast-episode-playback` Edge Function.
- **Guest Lounge:** authenticated guest profile, guest applications, own invitations, accept/decline actions, guest recording-room preparation, readiness flag, and messages in the guest's own open host threads. Queries select no private storage paths or recording asset URLs.
- **Challenges:** public challenge catalog, personal participation, existing `join_podcast_challenge` RPC, and server-calculated progress refresh through `refresh_podcast_challenge_progress`.
- **Community:** public Podcasting/Community circles only; authenticated members can join public circles and publish text discussions. Private circles, meeting links, direct messages, and media paths are not surfaced.
- **Rankings:** existing public RPCs for completed episodes, qualified plays, and monthly reviewers. Public display names, usernames, avatars, and totals only; user IDs are not rendered.
- **Admin:** read-only metrics and catalog dashboard via existing `podcasting_admin_stats` RPC. Authorization is verified server-side by the existing admin check. No client-side role flag is trusted.
- **Authentication:** safe next-page validation is preserved through login/signup and email-confirmation redirects; password reset and session errors are handled without uncaught exceptions.

## Authorization and data boundaries

- Guest records use the existing row-level policies; browser requests are scoped to the signed-in guest ID.
- Challenge enrollment and progress use existing server functions; progress/rewards are not fabricated in the browser.
- Community directory queries only circles marked public and limited to the `podcasting` and `community` branch keys. Posts are read only for those visible circle IDs; posting requires an existing circle membership.
- Admin metrics are returned only after the server-side authorization function grants access.
- Public leaderboard data is fetched from the existing public RPCs. Private account fields are not queried.
- No media uploads, private file downloads, RSS distribution actions, production publishing, or administrative mutations were added.

## Remaining production gates

- The Phase 1.8 catalog hardening migration is still unapplied. Production public column grants, episode visibility policy, and the broad private audio Storage read policy remain unresolved.
- Creator remote draft persistence and publishing workflows remain feature-gated until their migration/RPC/Edge Function contracts pass production-shaped review.
- The active RSS feed function currently uses `author_name`, not `author_email`, in its iTunes author field. However, the deployed RSS query lacks the explicit published/active/free predicates and embeds raw `audio_url` values; Phase 2.42 documents the candidate hardening draft. The separate anon exposure of `author_email` remains a database-level security issue.
- Guest recording media and uploads remain unavailable in the Guest Lounge until bucket/object authorization and upload ownership are validated.
- Admin mutation, billing, role management, and production configuration actions remain outside the read-only dashboard.

## Validation

- Mocked Playwright tests cover Guest Lounge invitations/profile/application/messages, challenge enrollment/progress, admin allow/deny, Discover filters, Listener Studio library/queue/playlists, auth redirects/reset, Community join/post, and Rankings tabs.
- The suite uses synthetic fixtures and does not write production member records.
- The canonical isolated candidate workflow separately validates PostgreSQL migration/rollback and PostgREST HTTP authorization.


See [Phase 2.42 RSS distribution and playback security contract](PHASE-2-42-RSS-DISTRIBUTION-PLAYBACK-SECURITY.md) for the read-only production function audit and candidate remediation.
