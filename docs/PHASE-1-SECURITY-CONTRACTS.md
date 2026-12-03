# Podcasting 2027 — Targeted Schema & Storage Security Contracts

**Project:** `cevylpnoexugwgygvtgu`  
**Date:** 2026-12-03  
**Method:** Read-only PostgreSQL catalog inspection of table columns, grants, RLS policies, and Storage object policies. No rows, policies, buckets, or schema objects were changed.

## Canonical data model discovered

The existing project already contains a usable multi-part podcast model. The tables below are existing production objects; do not create replacements until their intended ownership and lifecycle are fully mapped.

| Capability | Existing table(s) | Contract observed |
|---|---|---|
| Editorial show catalog | `public.shows` | Stable `show_key`, slug/title/category, image/banner URLs, active/published flags; public reads are limited by `is_active = true`; write operations are admin-only |
| Creator-owned podcasts | `public.podcasts` | `creator_id`, title/slug/category, artwork, `rss_url`, status, explicit-content metadata, `rss_locked`, CrowRules Original flag |
| Episodes | `public.podcast_episodes` | Parent `podcast_id`, slug/title/description, audio/video URLs, chapters, transcript/show notes, draft/published/scheduled fields, access level, monetization metadata, media asset reference |
| Creator directory | `public.creators` | Editorial creator records; optional `member_id` links a creator to a member; public reads limited to active creators |
| Member identity/profile | `public.members`, `public.podcasting_profiles` | `members.user_id` links to Auth; podcasting profile `id` is the Auth UID in self-service policies; public profile SELECT currently allows all columns |
| Rankings | `public.podcast_rankings`, `public.podcast_ranking_chart_history` | Period/type/rank/score and captured/calculated timestamps; read policies are public |
| Listener library | `public.podcast_user_library`, `public.podcast_saved_episodes` | Rows scoped to `auth.uid() = user_id` |
| Queue and history | `public.podcast_user_queue`, `public.podcast_user_recently_played` | All operations scoped to the owning Auth UID |
| Playlists | `public.podcast_playlists`, `public.podcast_playlist_items` | Owner-scoped writes, public read for public playlists, collaborator read/editor access |

### Important distinctions

- `shows` and `podcasts` are separate models. The former looks like a curated/editorial show catalog; the latter is the creator-owned podcast entity. Do not merge them in the frontend without mapping relationships and current UI usage.
- `creators` is not itself the canonical Auth profile. Its optional `member_id` relationship must be respected.
- `podcast_playlists` is the listener playlist model. The repository history and database also contain separate `cr_playlists` / `cr_playlist_items` channel playout tables; do not confuse them.
- Rankings tables expose stored snapshots, but their calculation pipeline and freshness still need verification before they are treated as authoritative live rankings.

## RLS policy observations

The selected tables have RLS enabled and policies are present.

- `shows`: public read of active shows; admin-only insert/update/delete and admin full visibility.
- `podcasts`: anonymous read of published podcasts; authenticated users can read published rows plus rows they own/manage; creator insert/update/delete uses private helper functions.
- `podcast_episodes`: public read requires episode status published and parent podcast published; creator CRUD uses `private.can_manage_podcast(podcast_id)`; admin access uses private admin helper.
- `creators`: public read for active creator records; authenticated owner read is tied through `members.user_id`.
- `members`: users can read their own member row; admin operations use app metadata role claims and admin helpers.
- `podcasting_profiles`: public SELECT is currently `true`; self-service insert/update/delete is scoped to `auth.uid() = id`. Review the column set before exposing the entire row to the public.
- Listener library, saved episodes, queue, and recently played rows use owner checks against `auth.uid()`.
- Public playlist visibility is based on `is_public`; owner and collaborator policies provide write/editor access.
- Rankings and chart history currently have public SELECT policies.

Policy expressions call private helper functions such as `private.can_manage_podcast`, `private.current_podcast_creator_id`, `private.ensure_podcast_creator`, and `private.crowrules_is_admin_impl`. Their definitions and execute privileges must be reviewed before building privileged UI flows around them.

## Storage bucket and policy observations

Relevant buckets found:

| Bucket | Bucket visibility | Observed purpose / policy |
|---|---|---|
| `podcast-audio` | Private | Owner upload/read/update/delete policies exist; a separate `podcast_audio_public_read` SELECT policy is also granted to anon/authenticated for the entire bucket |
| `podcast-artwork` | Public | Owner upload/update/delete and public read policies exist |
| `cr-podcast-media` | Private | Creator media policies constrain first folder to `auth.uid()` |
| `cr-podcast-artwork` | Public | Creator folder-scoped upload/update/delete and public read; admin media policies also exist |
| `crowrules-podcast-studio` | Private | Bucket exists; detailed object policies still require separate inspection |
| `podcast-premium` | Private | Bucket exists; detailed object policies still require separate inspection |
| `podcast-live-recordings` | Private | Bucket exists; detailed object policies still require separate inspection |
| `guest-lounge-private` | Private | Bucket exists; no matching bucket-specific policy was returned by the targeted policy filter; inspect directly before use |
| `podcast-guest-recordings` | Private | Guest recording room read/upload/delete policies scope access to the creator, guest, and platform admin as appropriate |

### Priority storage review

The bucket `podcast-audio` is marked private, but the observed `podcast_audio_public_read` policy grants SELECT to `anon` and `authenticated` for any object where `bucket_id = 'podcast-audio'`. Its expression does not check the associated episode's publication status or access level.

Treat this as a **high-priority access-contract review** before Creator Studio uploads drafts, scheduled episodes, or premium audio into this bucket. A private bucket flag does not override a permissive object SELECT policy. The safest design may be to separate unpublished/private media from public published delivery, or make the object policy publication-aware through a carefully reviewed trusted relationship. Do not change this policy in this phase.

The separate owner and creator policies for `podcast-audio` overlap. Review them for redundancy and intended update/upsert behavior before altering any policy.

## Frontend integration rules

1. Public discovery should query published `podcasts` and published `podcast_episodes`; do not assume `shows` and `podcasts` are interchangeable.
2. Creator management should use the existing creator ownership helper/policy model, not a client-supplied creator ID as proof of ownership.
3. Listener data writes must bind the row owner to the current Auth UID.
4. Profile UI must select only intended public fields rather than relying on broad `select('*')` against `podcasting_profiles`.
5. Never send drafts or premium media through a bucket with a broad public SELECT policy.
6. Use signed URLs or trusted delivery for private media only after verifying the relevant Storage policies and media entitlement checks.
7. Treat the rankings tables as snapshot storage; verify refresh jobs, period boundaries, and metric definitions before displaying charts.
8. Keep service-role and secret keys server-side.

## Remaining verification

- Inspect definitions and execute privileges of the private helper functions referenced above.
- Inspect all policies and object access paths for `crowrules-podcast-studio`, `podcast-premium`, `podcast-live-recordings`, and `guest-lounge-private`.
- Confirm whether the public-read policy on `podcast-audio` is intentional and whether every object in that bucket is safe for anonymous access.
- Verify exact storage upload size/MIME constraints and the worker's object naming convention.
- Verify the Auth UID relationships for creator, member, and profile creation/update flows.
- Verify RSS generation and feed URLs against the existing feed tables and worker code.
- Verify the rankings refresh job and whether stored snapshots are current.

**No production changes were made.**
