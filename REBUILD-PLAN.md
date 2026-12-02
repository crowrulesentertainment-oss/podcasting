# CrowRules Podcasting — Rebuild Plan

## Rebuild rules
- Replace the frontend with a modular, multi-page HTML/CSS/JavaScript experience.
- Preserve the existing Supabase project, Auth users, database records, Storage objects, Edge Functions, and Row Level Security.
- Do not add, rename, drop, truncate, or rewrite production tables as part of the frontend rebuild without a separate reviewed migration.
- Use only the publishable/anon key in browser code. Never commit service-role or secret keys.
- Connect each feature to the existing schema only after checking its columns, grants, RLS policies, and intended access model.
- Keep the rebuild on `rebuild/foundation` until it is reviewed and ready.

## Current frontend foundation
- Cinematic dark visual system with crimson, silver, white, and gold accents.
- Responsive homepage with hero, discovery categories, creator CTA, and community section.
- Session-only intro animation with skip control and reduced-motion support.
- Shared fade navigation transition.
- Starter audio dock and playback event interface.
- Product Launch Day official badge link.
- Initial page shells: Home, Discover, Rankings, Community, Live, Creator Studio, Login, Signup, About.
- Supabase browser configuration placeholder points to the existing project URL; publishable key intentionally remains unset pending verified configuration.

## Existing backend inventory (read-only audit)
Project: `cevylpnoexugwgygvtgu` (`crowrulesentertainment`, us-west-2; active/healthy).

Verified current row counts:
- `public.shows`: 7
- `public.podcasts`: 4
- `public.podcast_episodes`: 24
- `public.creators`: 18
- `public.members`: 13
- `public.podcast_badge_definitions`: 19

Relevant existing tables include:
- Catalog: `shows`, `podcasts`, `podcast_episodes`, `creators`
- Members: `members`, `podcasting_profiles`
- Listening: `podcast_user_library`, `podcast_user_queue`, `podcast_user_recently_played`, `podcast_saved_episodes`
- Playlists: `podcast_playlists`, `podcast_playlist_items`, `podcast_playlist_collaborators`, plus the separate `cr_playlists` / `cr_playlist_items` channel-playout tables
- Social: `community_follows`, `podcast_show_posts`, `podcast_show_post_comments`, `podcast_profile_comments`
- Recognition: `podcast_badge_definitions`, `community_member_achievements`
- Rankings: `podcast_rankings`, `podcast_ranking_chart_history`

The audited application tables listed above report RLS enabled. This is not a complete policy audit; individual policies and storage bucket rules must be reviewed before wiring write operations.

## Build phases
1. **Foundation and schema map** — complete page shell, design tokens, responsive navigation, motion preferences, verified Supabase config, table/policy/storage inventory.
2. **Public discovery** — live shows and episodes, categories, show and episode details, search, featured content.
3. **Listening system** — persistent player, queue, progress, saved episodes, library, playlists, listening history.
4. **Member experience** — existing Auth integration, profiles, follows, notifications, settings.
5. **Social community** — feed, posts, reactions, comments, groups, messaging, events, privacy controls.
6. **Creator Studio** — show and episode management, uploads, RSS, schedules, analytics, collaboration.
7. **Live and programming** — live rooms, premieres, chat, replays, schedules.
8. **Rankings and challenges** — accurate period-based rankings, badges, achievements, seasonal challenges.
9. **Administration and hardening** — moderation, reporting, audit logs, storage controls, accessibility, performance, security verification.

## Not yet implemented
The initial branch is a frontend foundation, not a production-ready platform. Authentication forms, live Supabase reads/writes, actual catalog cards, fully persistent cross-page audio, RSS publishing, live streaming, social actions, and admin operations remain to be built and tested.

## Phase 2 implementation update
- Added the existing project's public publishable key to the rebuild's browser configuration. No service-role key is used.
- Added one shared supabase-js browser client (pinned CDN version 2.119.2) with session persistence and token refresh.
- Connected homepage sections to active public shows, published episodes, and active creator profiles.
- Connected Discover to real shows, published podcasts, published episodes, and active creators, with text search and type filtering.
- Added direct audio playback for catalog episodes whose audio_url is a direct supported audio/media file. YouTube watch links are not incorrectly sent to the HTML audio element.
- Added email/password login, registration, and password-reset UI using the existing Supabase Auth project.
- Verified in a transaction using the `anon` database role that public reads currently return 4 active shows, 4 published podcasts, 24 published episodes, and 18 active creators.
- No production SQL, table, policy, bucket, auth-provider, or member-record changes were made.

## Phase 2 remaining verification
- Browser end-to-end testing of sign-in, sign-up, password reset, catalog display, and media playback is still required on the deployed preview.
- Public catalog artwork is incomplete in the current records; the frontend uses available artwork URLs and a neutral fallback image when artwork is absent.
- Badge definitions are not wired into the anonymous catalog; their access policy is authenticated-only and should be used in signed-in member views after session testing.
- The audio dock currently works within the loaded page. Seamless playback across full page navigation requires the next player-shell/history-navigation implementation.
- Rankings are not connected yet; the current play counters are not a verified time-window analytics source.
