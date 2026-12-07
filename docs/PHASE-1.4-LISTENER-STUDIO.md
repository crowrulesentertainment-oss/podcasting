# Phase 1.4 — Listener Studio

## Scope delivered
- Listener Studio route at listener-studio.html.
- Listener profile display name, handle, bio, and public visibility using cr_podcast_profiles_v5.
- Follow/unfollow shows using cr_podcast_follows_65.
- Personal listening history using cr_listener_history_652.
- Continue listening and resume position using cr_podcast_playback_progress.
- Private playlists using cr_podcast_playlists_v5 and cr_podcast_playlist_items_v5.
- Category-affinity recommendations based on the listener's own history and followed shows, using the existing published podcasts catalog.
- Existing rankings and aggregate listen systems are not replaced or written by this phase.

## Verified existing database contracts
- cr_podcast_profiles_v5: one row per user; own-row ALL policy, plus a public-profile read policy.
- cr_podcast_follows_65: unique (podcast_id, follower_id); own-follower select/insert/delete policies.
- cr_listener_history_652: unique (user_id, episode_id); own-row ALL policy.
- cr_podcast_playback_progress: unique (user_id, episode_id); authenticated own-row select/insert/update policies.
- cr_podcast_playlists_v5: own-row ALL policy; public read policy for public playlists.
- cr_podcast_playlist_items_v5: playlist-owner ALL policy; public read for items belonging to public playlists.
- Published show/episode boundaries remain enforced by reading podcasts.status = 'published' and podcast_public_episodes.status = 'published' with a non-null published_at.
- No production tables, columns, indexes, functions, views, grants, policies, buckets, or Edge Functions were changed.

## Playback behavior
The shared player emits a same-page custom progress event. The universal app shell listens on every application page and upserts personal progress and history no more often than once per 45 seconds. Continue listening resumes at the saved position. verified_seconds is deliberately not written by browser code; verified listening and ranking calculations remain backend-owned. The player continues to require a user gesture to resume after a page navigation.

## Rankings and listening-statistics boundary
- `crp_podcast_rankings` was verified as a `security_invoker=true` view with anon/authenticated SELECT. Its current four published-show records report zero plays, completions, follows, and score; the UI omits empty ranking labels instead of implying a live rank.
- `cr_podcast_verified_listening_totals` has an explicit deny-API policy. `cr_podcast_listens` exposes browser INSERT but no browser SELECT policy. The client does not read verified totals, insert synthetic listen events, or write ranking events. Verified listening and ranking calculations remain owned by the existing backend.
- The personal library and time summary use the listener's own RLS-protected history rows, not the platform-wide verified analytics tables.

## Preferences and recommendations
- Listener profile fields are stored in the existing profile table.
- Device-level player/recommendation toggles are stored in localStorage and are not account security settings.
- Recommendations are generated client-side from the categories of shows in the user's listening history and followed shows. They do not alter the existing ranking backend.

## Safety and release gates
- No production activation, homepage switch, root countdown change, or backend migration is included.
- New playlists are explicitly created with is_public: false.
- The public-profile checkbox is opt-in for new profiles.
- Existing profile and listening data remain intact.
- Browser end-to-end tests have not been run; this repository does not yet provide a configured browser test runner for this route.
- Before production use, perform signed-in/anonymous browser tests, verify playlist visibility and account switching, and review playback sync behavior on mobile and background tabs.
