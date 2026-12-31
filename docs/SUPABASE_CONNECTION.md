# CrowRules Podcasting — Supabase connection

## Production project
- Supabase project: `crowrulesentertainment`
- Project ref: `cevylpnoexugwgygvtgu`
- API URL: `https://cevylpnoexugwgygvtgu.supabase.co`
- Browser key: the active Supabase **publishable** key, configured in `assets/js/supabase-client.js`.

The publishable key is intended for browser use. Never put a Supabase secret or service-role key in GitHub Pages, HTML, JavaScript, or any other client bundle. Database access remains governed by the existing Row Level Security policies.

## Existing data model used by the app
- `public.creator_profiles` — signed-in user's creator profile and linked `creator_id`.
- `public.members` and `public.creators` — existing member-to-creator relationship and fallback creator lookup.
- `public.podcasts` — show records.
- `public.podcast_episodes` — episode metadata and publication state.

The app uses the existing `private.ensure_podcast_creator()` / `private.can_manage_podcast()` authorization path through the project's current policies. Do not replace these with client-side role checks.

## Existing media buckets
- `cr-podcast-artwork` — public artwork, 10 MiB configured limit.
- `crowrules-podcast-published` — public published audio, 50 GiB configured limit.

Uploads are placed under a first-level folder equal to the authenticated user's UUID, matching the existing storage policies. The app uses ordinary non-upsert uploads.

## Client behavior
- Supabase JS client persists and refreshes sessions in the browser.
- The shared header performs a small read against `public.podcasts` and displays a connection status.
- Account creation and sign-in use Supabase Auth. New registrations send the metadata expected by the existing `handle_podcasting_new_user()` trigger (`app=podcasting`, `signup_role=Listener|Creator`). Creator registration creates the existing member/creator records; listener registration creates a listener member record. Existing accounts are not silently promoted to creators.
- Creator publishing is only available to users linked to an active creator record. The studio resolves creator identity through the same canonical `members` → active `creators` relationship used by `private.ensure_podcast_creator()` in the database, so client identity and Row Level Security authorization agree. Listener registration does not grant creator permissions.
- Show and episode writes are checked by existing database RLS and constraints. Episodes are only published after their parent show is published, and publication advances `production_stage` to `published`.

## Deployment and Auth URL checklist
In Supabase Dashboard → Authentication → URL Configuration, confirm the Site URL and Redirect URLs include the actual deployed podcasting origin and path used by GitHub Pages (for example `https://crowrulesentertainment-oss.github.io/podcasting/**`). Add any production custom domain only after confirming its exact hostname. Keep redirect URLs as narrow as practical.

## Verification notes
The project API URL, active publishable key, schema columns, key constraints, relevant RLS policies, and storage bucket policies were inspected. The Supabase project reports `ACTIVE_HEALTHY`. The repository's browser-side sign-in, upload, and publish flows still require an end-to-end browser test with a real signed-in creator account.


## Connection and security review
- The project is active and healthy.
- The database grants `anon` SELECT and `authenticated` SELECT/INSERT/UPDATE on the show and episode tables; the existing RLS policies then constrain which rows can be read or changed.
- The configured public buckets and their existing creator upload policies were verified.
- Supabase's project-wide advisors also report pre-existing SECURITY DEFINER views/functions and performance findings elsewhere in this shared CrowRules database. Those were not changed as part of this integration because they may support other CrowRules sites and workflows; review them separately before altering shared permissions.


## YouTube, show pages, seasons, and episode pages
- Episode records already include `youtube_video_id`, `video_url`, `season_number`, and `episode_number`; the frontend uses these existing fields and does not require a schema migration.
- Creator Studio accepts a YouTube watch, youtu.be, Shorts, or live URL and validates/extracts its 11-character video ID before saving. YouTube playback uses the privacy-enhanced `youtube-nocookie.com` embed host.
- Public show pages are served from `/show/?id=<podcast UUID>` and display published episodes grouped by season.
- Public episode pages are served from `/episode/?id=<episode UUID>` and show the YouTube embed, audio player when present, show notes, and a link back to the parent show.
- Season zero is displayed as Specials; ordinary season numbers are displayed as Season N. Episode numbers are optional.
- The same published-state filters and existing Supabase RLS protections apply to show and episode detail queries.

## Episode editing and podcast rankings
- Creator Studio now provides an Edit action for each managed episode. It updates the existing `podcast_episodes` row (no duplicate episode), including title, description, season/episode number, YouTube URL/video ID, show notes, transcript, explicit-content flag, and optional replacement audio.
- Episode updates rely on the existing `podcast_episode_creator_update` RLS policy; no service-role key or client-side privilege escalation is used.
- Public `/rankings/` shows the all-time most-played published shows and episodes using the existing `podcasts.total_plays`, `podcast_episodes.total_plays`, and `podcast_episodes.play_count` counters.
- Audio play counts are synchronized from `cr_episode_listening_sessions`: each newly inserted playback session increments the episode `play_count` (the generated `total_plays` alias) and its parent show's `total_plays` exactly once. Pause/resume events update the same session; a new playback/replay gets a new pseudonymous session UUID. Historical session totals are backfilled without lowering existing counters.
- Homepage/show cards, show and episode detail pages, episode directories, public rankings, and creator analytics use the synchronized counters. Downloads and YouTube video views remain separate metrics. Raw listening-session rows remain unavailable to public clients; playback tracking uses the existing scoped RPC.
- Daily/weekly/monthly/yearly public charts are not enabled in this iteration: date-bucketed analytics tables currently have creator/admin-scoped read policies. Do not expose them by changing those policies globally; a narrowly scoped, reviewed public aggregate is needed before adding period-specific charts.

## Live visitor counter
- The shared site header displays the live visitor count for the exact page route currently being viewed; counts are not combined across unrelated pages.
- Detail routes that use an `id` query parameter are counted separately by ID, so separate show and episode pages have independent counts.
- Each browser tab receives a random UUID stored in session storage; no name, email, IP address, or account identity is collected by this feature.
- The browser calls `public.podcasting_live_visitor_heartbeat(uuid, text)` every 20 seconds. The database counts active tab IDs for the requested page path seen in the last 90 seconds, so a visitor is considered active for a short grace period after closing or losing connectivity.
- The presence table has RLS enabled and no direct client table privileges. The narrowly scoped SECURITY DEFINER RPC is the only client entry point and grants execute only to anon/authenticated roles.
- Counts represent active browser tabs, not verified unique human beings; opening the same page in another tab or browser creates another visitor ID.

## Sitewide traffic analytics and Admin Mission Control
- The shared browser app records a page-view event on each page load through `public.podcasting_record_page_view(uuid, uuid, uuid, text, text, text, text)`, and refreshes active presence through `public.podcasting_touch_live_presence(uuid, text, text)`.
- A first-party pseudonymous visitor UUID is stored in local storage; a separate tab/session UUID is stored in session storage. The page path is normalized and only the detail-page ID is added to the path; arbitrary query strings and fragments are not recorded.
- The existing `podcasting-live-visitor-geolocation` Edge Function resolves approximate location from the request IP using ipwho.is and updates the active presence session. The Admin page labels this data approximate; city-level geolocation may be imprecise. No IP address is stored in the analytics tables.
- The admin dashboard reads the existing admin-only RPCs for live activity, page views, page rankings, and geographic rankings. These RPCs verify the active CrowRules administrator in the database; the public analytics tables are not exposed for direct admin browsing.
- The Email Center invokes the existing `podcasting-admin-email-center` Edge Function. It limits audiences to eligible, confirmed recipients and marketing-consent rules, records campaign deliveries, and requires a separate in-panel confirmation before sending. Email delivery credentials remain server-side.
- The dashboard includes daily, weekly, monthly, yearly, and all-time page-visit rankings; geographic summaries by city, state/region, and country; badge catalog/assignment records; and show, episode, and creator leaderboards.


## Membership hardening follow-up
- Social registration now requires the same explicit Terms of Service and Privacy Policy checkbox as email/password registration. The OAuth callback carries the accepted timestamp and terms version into the authenticated user metadata update.
- The private consent trigger records both initial signup inserts and the post-OAuth metadata update. The consent ledger remains inaccessible to anon and authenticated clients; writes are trigger-only.
- The public podcast creator profile views now use PostgreSQL `security_invoker=true`. Their base-table RLS policies restrict public rows to opted-in creator/host profiles with Active membership, and anonymous access is limited to the columns used by those curated views.
- Existing listener, creator, host, and elevated member roles are not overwritten during an OAuth return. The creator ownership policies for shows and episodes remain unchanged.
- The Supabase security advisor still reports security-definer views in other CrowRules products and one podcast rankings view. Those shared objects were not changed as part of this membership pass.
