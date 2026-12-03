# Phase 1.7 — Compatibility Map & Backend Hardening Plan

**Status:** Compatibility mapping completed; no production changes.
**Repository branch:** `podcasting-2027`
**Historical implementation reference:** `dbd28be003eedcfcfa57d2b756f2d66a4d3fc771` (read-only audit; not restored)
**Supabase project:** `cevylpnoexugwgygvtgu`

## Executive summary

The prior full Podcasting implementation has important workflows worth preserving. Its architecture is not a single frontend: it includes browser modules, Supabase Edge Functions, a private media-processing worker, RSS delivery, rankings, listening activity, and community groups.

The compatibility review confirms the following:
- Existing browser modules expect a single global `window.crSupabase` client.
- The new Phase 1.5 shell currently exports a module-scoped `supabase` client and does not yet provide that legacy global. This is intentional but means old modules cannot simply be copied into new pages without a deliberate adapter or import refactor.
- Public catalog modules query the base tables directly and do not consistently enforce the full published/free visibility contract.
- The Creator Studio and media worker depend on private creator media records in `crowrules-podcast-studio`.
- RSS and private playback already have server-side authorization logic that should be retained and reviewed, not replaced with browser-side storage URLs.
- Groups and rankings are separate systems with their own data and access contracts. They should be integrated as distinct modules, not folded into the podcast catalog.

## 1. Existing integration map

| Capability | Historical implementation | Existing data/services | Compatibility requirement |
|---|---|---|---|
| Browser Supabase bootstrap | `assets/js/config.js`, `assets/js/supabase-client.js` | Supabase Auth + PostgREST | One browser client per page; old modules expect `window.crSupabase` |
| Public catalog | `assets/js/catalog.js` | `shows`, `podcasts`, `podcast_episodes`, `creators` | Replace base-table public reads with the reviewed public projection |
| Show/episode listening | `assets/js/listening.js`, `assets/js/app.js` | `podcasts`, `podcast_episodes`, `cr_podcast_activity_v5` | Route private playback through the existing playback Edge Function; persist progress only for the signed-in owner |
| Creator publishing | `assets/js/creator-studio.js` | `podcast_creators`, `podcasts`, `podcast_episodes`, `cr_creator_media_assets_62` | Preserve owner/collaborator permissions, draft/schedule/publish state, and creator-only metadata |
| Private media processing | `media-worker/worker.js`, `.github/workflows/media-processing.yml` | `crowrules-podcast-studio`, `cr_creator_media_assets_62` | Keep server secret inside GitHub Actions only; worker runs on a five-minute schedule and writes private derivatives |
| Secure playback | `supabase/functions/podcast-episode-playback/index.ts` | Published episode, podcast, creator media asset, signed Storage URL | Retain publication/free checks, validate caller session for private derivatives, and return short-lived signed URLs |
| RSS feed | `supabase/functions/podcast-rss-feed/index.ts` | Published podcast + published/free/active episodes | Keep RSS generation server-side; preserve RSS metadata and chapter support |
| RSS audio enclosure | `supabase/functions/podcast-rss-enclosure/index.ts` | Published/free episode + creator asset ownership + Storage signed URL | Keep enclosure delivery as the controlled RSS media path |
| RSS chapters | `supabase/functions/podcast-rss-chapters/index.ts` | Published/free episode + chapter JSON | Preserve free/public checks and chapter format |
| Distribution dashboard | `assets/js/distribution-dashboard.js` | Creator memberships, podcasts, episodes, documentary project/distribution tables, RSS endpoint | Creator-scoped access; preserve documentary syndication relationships |
| Rankings | `assets/js/rankings.js` | `podcast_ranking_chart_history`, `podcast_rankings`, catalog entities | Preserve snapshot and metrics tables; catalog entity lookup must use public-safe projections |
| Groups | `assets/js/groups.js` | `podcast_community_circles`, memberships, posts, replies, events, invites, reactions, RPC `accept_circle_share_invite` | Keep Groups as an independent module with its existing membership/RLS model |
| Auth and account recovery | `assets/js/auth.js`, `assets/js/reset-password.js` | Supabase Auth | Preserve existing users and session continuity; no new auth provider/config changes in this phase |

The historical source was inspected at the recorded commit only. It has not been restored wholesale to the new branch.

## 2. Specific compatibility findings

### A. Client bootstrap contract

The historical `assets/js/supabase-client.js` creates one browser client and assigns it to `window.crSupabase`. Most legacy modules use `const db = window.crSupabase`.

The Phase 1.5 client uses an ES module export:

```js
import { supabase } from "./supabase-client.js";
```

It does not currently assign `window.crSupabase`. Before porting a legacy module, choose one contract:
- **Preferred long-term:** refactor modules to import the shared client explicitly.
- **Compatibility bridge:** expose the exact same imported client as `window.crSupabase` from one shared bootstrap module, without creating a second client.

Do not initialize a second client per page. Preserve the project's existing Auth storage key/default behavior.

### B. Public catalog contract is inconsistent

The historical `catalog.js` queries:
- Active `shows`
- Published `podcasts`
- Published `podcast_episodes`
- Active `creators`

The episode queries filter `status = 'published'` but do not consistently require:
- `is_published = true`
- `is_active = true`
- `access_level = 'free'`
- Parent podcast status = `published`

Some catalog projections include `audio_url`. This is incompatible with the new backend security findings and risks exposing direct media addresses or premium/draft metadata.

**New contract:** public catalog reads must return only intentionally public fields for active shows, published podcasts, and published/free/active episodes whose parent podcast is published. Do not return `author_email`, processing state, production stage, private storage paths, private asset IDs, or playback URLs in public directory results. Artwork URLs may be returned only after the bucket/source is confirmed public.

### C. Creator Studio contract is different from public catalog

The historical Creator Studio:
- Checks `podcast_creators` memberships with `can_manage = true`.
- Reads creator-owned podcast rows and the show's episodes.
- Uses `cr_creator_media_assets_62` for private uploads and processing state.
- Uploads to private `crowrules-podcast-studio`.
- Creates short-lived signed URLs for creator previews.
- Writes drafts, scheduled episodes, and published episodes.
- Restricts RSS scheduling to free episodes.

Its use of internal fields such as `author_email`, `production_stage`, and `media_asset_id` is appropriate only within the authenticated creator management path, subject to its existing RLS and grants. Do not reuse this projection in public pages.

### D. Secure playback and RSS already have useful server-side controls

The historical playback Edge Function checks that the episode is published, its parent podcast is published, and its access level is free. For private derivatives it requires a valid signed-in user, validates the media asset, confirms a show manager owns it, checks the normalized derivative, and creates a short-lived signed URL.

The RSS feed, enclosure, and chapters functions independently filter published, active, free episodes and published parent podcasts. The enclosure path validates the asset bucket and creator ownership before creating a signed Storage URL.

These functions are important existing assets. Review their deployment/auth settings and edge cases, but do not replace them with direct browser Storage access.

### E. Media worker is a trusted server-side component

The previous workflow runs every five minutes, passes `SUPABASE_SECRET_KEY` only to the GitHub Actions runner, and processes private objects from `crowrules-podcast-studio`. The worker claims and updates media asset rows and writes derivatives. It must never run with a publishable key, and its secret must never enter the browser bundle.

### F. Groups and rankings should remain separate

Groups uses dedicated circle, membership, post, reply, event, invite, reaction, and collaboration tables plus the `accept_circle_share_invite` RPC. Rankings uses `podcast_ranking_chart_history` and `podcast_rankings`, then resolves catalog entities and playback actions.

These systems have distinct authorization rules and should be integrated after the core public catalog contract is stable. Their existing tables should not be renamed or repurposed as part of this frontend rebuild.

## 3. Proposed backend hardening sequence

No SQL in this section has been applied. These are design tasks for a reviewed migration set.

### Migration set A — Anonymous catalog projection

1. Inventory all current grants and dependent consumers for `podcasts`, `podcast_episodes`, `shows`, and `creators`.
2. Define the exact public column allowlist for each public catalog entity.
3. Remove broad anonymous table-level reads only after replacing them with a compatible safe projection (column-level grants or a narrowly defined public view/RPC).
4. Ensure public episode rows require `status = 'published'`, `is_published = true`, `is_active = true`, `access_level = 'free'`, and a published parent podcast.
5. Preserve authenticated creator/collaborator management access through existing RLS and grants.
6. Review view ownership, `security_invoker`, search path, and execute grants before exposing any view or RPC.

Avoid a blanket revoke: authenticated creator tools, existing integrations, and RSS/server-side functions may depend on current grants.

### Migration set B — Podcast audio Storage

1. Confirm every existing `podcast-audio` object-key format and whether objects are actually referenced by current published episodes.
2. Map object keys to episode IDs and creator ownership.
3. Choose one supported public-free delivery strategy: a narrowly scoped Storage policy or the existing server-side playback/enclosure resolver.
4. Remove the all-object anonymous SELECT rule only after confirming no current public feed/player depends on direct object URLs.
5. Keep premium, draft, and guest media private.
6. Test anonymous access to a known published free object, a draft object, a premium object, an unrelated object, and an unknown key.

Do not infer the Storage object path from a bucket name or assume it embeds an episode UUID.

### Migration set C — Premium and guest access

1. Review the subscription entitlement source and the full `podcast-premium` policies.
2. Verify the current guest-room invitation/membership model before granting any access to `guest-lounge-private`.
3. Ensure signed URLs are issued only after entitlement or invitation checks and have appropriate short expiry.
4. Do not enable premium playback until the entitlement check is verified in the Edge Function, not only in the frontend.

### Migration set D — Function/view exposure review

1. Inspect `podcast_public_member_profiles` and `podcast_rankings_period_live` view definitions and security semantics.
2. Inspect podcast-related SECURITY DEFINER RPCs, including their caller-role checks and search paths.
3. Review the admin lookup dependency before exposing the Admin page.
4. Keep unrelated project-wide advisor findings out of Podcasting migrations unless their ownership and impact are confirmed.

## 4. Frontend integration sequence after remediation

1. Add a compatibility adapter or refactor modules to import the shared client.
2. Add a dedicated `public-catalog.js` module that calls only the approved projection.
3. Connect Discover to published podcasts, episodes, shows, and creator cards.
4. Connect show and episode detail pages.
5. Wire playback through `podcast-episode-playback`; never use a raw private Storage URL.
6. Integrate listener library/activity and rankings using owner-scoped queries and approved public metadata.
7. Restore Creator Studio using the authenticated creator membership model.
8. Integrate Groups as a separate feature set.
9. Integrate RSS distribution and creator feed controls.
10. Enable guest and admin flows only after their specific access contracts are verified.

## 5. Required role-based test matrix

| Test identity | Public catalog | Creator drafts | Free private derivative | Premium episode | Guest recording | Admin tools |
|---|---|---|---|---|---|---|
| Anonymous visitor | Public-safe fields only | Denied | Denied | Denied | Denied | Denied |
| Signed-in listener | Public-safe fields + own library | Denied | Only if product rules allow; validate playback function | Entitlement required | Denied | Denied |
| Podcast owner/manager | Public-safe fields + own management records | Allowed for managed show | Allowed for managed show through secure resolver | Owner management only; listener entitlement is separate | Only if explicitly invited | Denied unless separately admin-authorized |
| Premium subscriber | Public-safe fields + entitled premium metadata | Denied | Per episode access rule | Allowed only after server-side entitlement check | Denied | Denied |
| Invited guest | Public-safe fields | Denied | Denied unless also creator/member | Denied unless separately entitled | Only own invited session | Denied |
| Administrator | Public-safe fields + admin scope | Explicit admin workflow only | Explicit admin workflow only | Explicit admin workflow only | Explicit admin workflow only | Server-verified admin only |

The matrix is a target behavior specification, not a statement that every path is currently implemented.

## 6. Phase 1.7 exit criteria

- [x] Historical browser, Edge Function, and media-worker consumers identified.
- [x] Legacy browser client contract documented.
- [x] Public catalog and creator data paths separated.
- [x] Existing playback and RSS authorization paths identified for reuse.
- [x] Groups, rankings, and documentary distribution dependencies separated.
- [x] Backend hardening sequence documented.
- [ ] Existing production consumers of the affected table grants fully inventoried.
- [ ] Storage object-key formats mapped to episode rows.
- [ ] Premium entitlement source and guest invitation authorization verified.
- [ ] Migration SQL and rollback scripts drafted and reviewed.
- [ ] Production migration approval obtained.

**Current decision:** continue with read-only schema/dependency mapping and draft migration design. Do not connect Discover to the base catalog tables or alter production access policies yet.
