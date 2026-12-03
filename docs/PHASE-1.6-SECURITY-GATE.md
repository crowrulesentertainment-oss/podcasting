# Phase 1.6 — Data Integration Security Gate

**Status:** Audit completed; live catalog integration intentionally held pending security review.
**Backend project:** `cevylpnoexugwgygvtgu`
**Scope:** Read-only inspection only. No production policies, grants, buckets, schema, Auth settings, or data were changed.

## Executive finding

The existing backend contains the data needed for a public podcast directory, but the current anonymous table and Storage access rules are broader than the new frontend should rely on. Do not connect the new Discover page directly to the existing catalog tables until the public projection and media access rules have been reviewed and corrected.

## Verified catalog model

- `public.podcasts` is the creator-owned podcast entity and has 4 published rows at audit time.
- `public.podcast_episodes` belongs to a podcast. At audit time it contained 24 published episodes and 1 draft episode.
- `public.shows` is a separate editorial/show catalog with 7 rows. It must not be confused with creator-owned podcasts.
- `public.creators` is a separate creator directory/identity table.
- `public.podcasting_profiles` is the member-facing profile table.

Do not merge the `shows` and `podcasts` concepts in the frontend. Use explicit field projections; never use `select('*')` on these tables.

## Critical findings

### 1. Anonymous table grants expose private/internal columns

Confirmed with `has_column_privilege` checks:

- `anon` can SELECT `public.podcasts.author_email`.
- `anon` can SELECT `public.podcasts.social_links`.
- `anon` can SELECT `public.podcast_episodes.audio_url`.
- `anon` can SELECT `public.podcast_episodes.youtube_processing_status`.
- `anon` can SELECT `public.podcast_episodes.production_stage`.

The tables have table-level SELECT grants for `anon`; RLS filters rows, not individual columns. Therefore selecting only safe columns in the new UI is good frontend hygiene, but it does not close the backend exposure.

**Required remediation review:** define a deliberate public projection (safe view with invoker semantics where feasible, or carefully designed column grants/RPCs) and preserve the existing creator/admin workflows. Check dependent applications before changing grants. Do not apply a blanket revoke without mapping existing readers and writers.

### 2. Public episode policy does not distinguish free and premium access

The `podcast_episode_public_read` policy permits anonymous SELECT when an episode has `status = 'published'` and its parent podcast has `status = 'published'`. It does not check `access_level`.

At audit time the 24 published episode rows were marked `free`, and the one draft was also marked `free`. That snapshot does not make the policy safe for future premium episodes.

**Required remediation review:** public/anonymous episode projection should include only published, free episodes. Premium episode metadata and playback must be delivered through a separate authenticated/subscription-aware path. Preserve creator and admin access paths.

### 3. Podcast audio bucket has a broad public-read object policy

Bucket `podcast-audio` is configured as private, but policy `podcast_audio_public_read` grants SELECT to `anon` and `authenticated` for every object whose bucket ID is `podcast-audio`. The predicate does not check owner, publication status, episode access level, or subscription.

This is a policy/bucket mismatch: the bucket's private flag does not override an object SELECT policy that grants anonymous access.

**Required remediation review:** replace the broad rule with a path-to-episode authorization rule for published free audio only, or route playback through a trusted resolver that checks the episode and entitlement. Confirm the actual object-key conventions before authoring the policy. Keep owner and admin management paths working. Do not upload drafts or premium media to this bucket until resolved.

## Other Storage observations

| Bucket | Configuration / observed policies | Frontend rule |
|---|---|---|
| `podcast-premium` | Private; creator owner policies plus subscription-aware SELECT policy | Never expose raw public URLs; use authenticated authorized access |
| `podcast-live-recordings` | Private; creator-owned first-folder path policies | Owner-only unless a separately reviewed share workflow exists |
| `podcast-guest-recordings` | Private; room membership (creator/guest) and admin read policy | Resolve access through the recording-room membership model |
| `guest-lounge-private` | Private; no matching `storage.objects` policies found | Treat as unavailable to browser clients until intended access model is defined |
| `crowrules-podcast-studio` | Private; owner policies plus documentary-festival production lead policies | Preserve both scopes; do not add broad client reads |
| `podcast-artwork`, `cr-podcast-artwork` | Public artwork buckets | Public artwork only; validate allowed content types and source URLs |
| `cr-podcast-media` | Private | Do not expose direct public URLs |

The bucket listing also shows existing artwork URLs may use other public buckets (for example, legacy avatar/image paths). Do not assume every artwork URL belongs to the two artwork buckets listed above.

## Authorization helper review

The inspected private helper functions are SECURITY DEFINER with fixed search paths and restricted execute grants to authenticated/postgres:

- `private.can_manage_podcast(uuid)`
- `private.current_podcast_creator_id(uuid)`
- `private.ensure_podcast_creator()`
- `private.crowrules_is_admin_impl()`
- `private.cr_platform_is_admin_impl()`

The podcast ownership helper uses the creator relation and `podcast_creators` collaborator permissions. The two platform-admin wrappers delegate to `private.cr_platform_is_admin_lookup()`. Continue reviewing that lookup and dependent functions before connecting admin controls.

## Project-wide advisor observations (not all Podcasting-specific)

The current Supabase security advisor snapshot reported:
- 91 RLS-enabled tables with no policies across the project. This includes private event/log tables where deny-by-default may be intentional; each table must be classified before remediation.
- 9 SECURITY DEFINER views across the project. Podcast-related examples include `podcast_public_member_profiles` and `podcast_rankings_period_live`; inspect their definitions and exposure semantics before using them.
- 37 SECURITY DEFINER functions executable by anon and 72 executable by authenticated across the project. Podcast-related examples include download-count, leaderboard, live-presence, public follow-count, and podcast launch-interest RPCs. Some may be intentionally public; inspect their definitions and data boundaries individually before the frontend calls them.

Do not bulk-revoke functions based only on the advisor lint. Confirm intent, caller role, internal authorization checks, and dependencies first.

## Safe frontend integration contract

Until the backend security gate is resolved:

1. Do not connect public Discover queries to `podcasts` or `podcast_episodes`.
2. Do not select author email, internal processing fields, or any unneeded metadata.
3. Do not use `audio_url` as a playback URL.
4. Do not use `getPublicUrl()` for private buckets.
5. Do not add browser-side role checks as a substitute for RLS or server-side authorization.
6. Do not expose admin controls or private guest recordings.
7. Keep all current production backend objects unchanged.

After the backend review, implement the public catalog using a minimal safe projection, then test anonymous, signed-in listener, creator, collaborator, premium subscriber, guest, and admin scenarios.

## Proposed order of work

1. Map all existing clients/workers that read `podcasts`, `podcast_episodes`, and their public RPCs.
2. Design a compatibility-preserving public catalog projection and access policy update.
3. Confirm the audio object-key format and write a published-free-only media access rule.
4. Verify premium subscription entitlement and guest-room membership paths.
5. Review public SECURITY DEFINER views/RPCs and the admin lookup dependency.
6. Prepare a reviewed migration set and a rollback plan; apply only after explicit production-change approval.
7. Connect Discover to the safe public projection and test the role matrix.

