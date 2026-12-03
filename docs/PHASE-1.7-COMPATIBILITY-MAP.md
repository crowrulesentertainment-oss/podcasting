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


## 2A. Additional live-backend findings: media inventory and entitlement readiness

A further read-only inspection of `storage.objects`, entitlement tables, and guest-room policies refined the earlier plan.

### Current object inventory

| Bucket | Objects found at audit time | Observed path convention / state |
|---|---:|---|
| `podcast-audio` | 1 | Legacy root object `Tacoma Nights.mp3`; owner is null |
| `crowrules-podcast-studio` | 4 | Three owner-prefixed original/project paths and one generated derivative path |
| `podcast-premium` | 0 | No current objects |
| `podcast-live-recordings` | 0 | No current objects |
| `guest-lounge-private` | 0 | No current objects |
| `podcast-guest-recordings` | 0 | No current objects |

The single legacy `podcast-audio` object is not named with an episode UUID. This confirms that a replacement Storage policy cannot safely assume all object names encode an episode ID. The actual public audio mapping must be resolved from episode records and any legacy URL/path references before changing the bucket policy.

The four creator-studio objects use UUID-prefixed owner paths. One derivative path is under `derivatives/{asset-id}/normalized-audio.mp3`; originals use an `originals/` or `projects/` subfolder. The media worker's exact object naming and database metadata remain the source of truth.

### Premium entitlement model exists, but is not currently populated

The live schema contains:
- `cr_podcast_monetization_products` — 7 rows
- `cr_podcast_product_episode_access` — 0 rows
- `cr_podcast_entitlements` — 0 rows
- `cr_podcast_premium_media` — 0 rows
- `cr_podcast_premium_access_events` — 0 rows
- `cr_podcast_subscriptions_65` — 0 rows

The entitlement table links a member user to a creator/product and stores Stripe customer/subscription identifiers, status, and start/end timestamps. Product-to-episode bindings are currently empty. The existing playback Edge Function from the historical implementation explicitly rejects non-free episodes with a 403 rather than checking `cr_podcast_entitlements`.

**Decision:** premium monetization records and product scaffolding exist, but an operational premium playback path is not verified. Keep premium episode creation and premium playback disabled in the new UI until a trusted Edge Function checks an active entitlement for the exact episode/product and writes access events appropriately. Do not infer entitlement from a client-side subscription row or from a creator's product list.

### Guest recording model is more complete than the Guest Lounge bucket suggests

The database contains a participant-based guest workflow:
- `podcast_guest_collaborations` — creator invites approved guests
- `podcast_guest_recording_rooms` — creator and guest identities are fixed to an accepted collaboration
- `podcast_guest_recording_assets` — room-scoped asset metadata
- `podcast_guest_threads`, `podcast_guest_messages`, and `podcast_guest_private_notes` — participant communications and creator-only notes

The inspected policies restrict room reads/updates to the creator, guest, or platform admin; guest recording assets are readable by room participants/admin; uploads are limited to a room participant uploading under their own user folder. The Storage bucket with these matching policies is `podcast-guest-recordings`, not `guest-lounge-private`. Both buckets currently have zero objects. The `podcast_guest_recording_rooms` and `podcast_guest_recording_assets` tables also have zero rows at audit time.

**Decision:** build the Guest Lounge against the collaboration/room model and the `podcast-guest-recordings` bucket only after testing the full invitation-to-room lifecycle. Do not invent a new `guest-lounge-private` policy or use that bucket as an alternative without confirming its intended purpose.


## 2B. Exact anonymous grants and policy alignment

The live grant/policy check confirms that `anon` currently has table-level SELECT grants on `shows`, `podcasts`, `podcast_episodes`, `creators`, and `podcasting_profiles`. A table-level SELECT grant makes every column selectable; frontend field selection alone is not a backend data boundary.

Current public row policies:
- `shows`: active rows.
- `creators`: active rows.
- `podcasts`: published rows.
- `podcast_episodes`: published rows whose parent podcast is published; it does not also require `is_published`, `is_active`, or `access_level = 'free'`.
- `podcasting_profiles`: unconditional SELECT (`USING (true)`) for anon and authenticated.

Additional defense-in-depth issue: `anon` also has table-level INSERT, UPDATE, and DELETE grants on `podcasting_profiles`, while the corresponding RLS write policies are scoped to `authenticated` and require `auth.uid() = id`. RLS currently prevents those anonymous write paths, but the grants are broader than necessary. A reviewed cleanup should revoke anonymous write grants while preserving the authenticated self-service policies.

The safe catalog migration must therefore do both:
1. Replace broad anonymous table SELECT grants with a deliberately limited public column/view/RPC contract; and
2. Tighten public row visibility, especially episode free/published/active rules and profile field exposure.

Do not change the public `podcasting_profiles` row policy to owner-only without first mapping profile cards, guest/creator identity displays, and other public profile features. A public profile projection is safer than exposing every profile column.


### Public episode media is currently stored in two different public buckets

A direct mapping of each Supabase Storage URL in `podcast_episodes.audio_url` to `storage.objects` found 10 matching existing episode assets, and all 10 object keys exist:

- 7 episode URLs point to the explicitly public `crowrules-podcast-published` bucket.
- 3 episode URLs point to the explicitly public `podcasting` bucket.
- 4 other published episodes use YouTube URLs.
- 11 episode rows have no `audio_url`; one of those is a draft test episode linked to the private Creator Studio media asset.
- None of the current episode `audio_url` values point to `podcast-audio`.

The two public buckets currently contain 12 and 22 objects respectively. Only 7 and 3 of those objects were matched to episode audio URLs in this pass; the remaining objects may be other media and must not be deleted or migrated based on this count.

The private `podcast-audio` bucket contains one legacy root object, `Tacoma Nights.mp3`, which is not referenced by the current `podcast_episodes.audio_url` values. Its all-object anonymous SELECT policy is still inconsistent with the bucket's private flag, but the current inventory did not find a published episode using it or evidence that current draft/premium episode media is stored there.

**Updated remediation decision:** preserve the two public buckets and their existing episode URLs. Do not move or rewrite current episode media as part of the first security migration. Treat `podcast-audio` as a separate legacy bucket: identify its owner/use and any non-episode references before removing the broad read policy. New public free media should be stored only in the approved public-published bucket after the publishing workflow has verified publication; drafts, premium assets, and guest recordings stay in private buckets.


## 2C. Deployed Edge Function verification

The connected Supabase project was checked directly. These are live deployments, not assumptions based on the historical Git commit:

| Function | Live state | JWT gateway setting | Verified behavior |
|---|---|---:|---|
| `podcast-episode-playback` | Active v5 | `verify_jwt = false` | Manually validates a user token for private Creator Studio derivatives; allows published/free external or public audio URLs without an account; signs private derivatives for 3,600 seconds |
| `podcast-rss-feed` | Active v4 | `verify_jwt = false` | Server-side secret key; published podcast only; includes published, active, free episodes; routes private Creator Studio media through the enclosure endpoint |
| `podcast-rss-enclosure` | Active v4 | `verify_jwt = false` | Server-side secret key; rechecks published, active, free episode and published parent; verifies creator media ownership before signing private media |
| `podcast-rss-chapters` | Active v3 | `verify_jwt = false` | Server-side secret key; rechecks published, active, free episode and published parent |
| `premium-media-playback` | Active v82 | `verify_jwt = true` | Validates the user, calls `authorize_my_podcast_playback`, audits grant/deny decisions, and signs premium media for 300 seconds |
| `premium-media-url` | Active v80 | `verify_jwt = false` | Manually validates a token and calls `get_podcast_episode_for_viewer`; this path has an execute-grant mismatch described below and should not be selected as the new client's premium endpoint without testing |

### Live playback authorization details

The deployed `private.authorize_my_podcast_playback_impl` checks `auth.uid()`, requires a published episode, permits `free/public` episodes, and for premium episodes requires an active row in `cr_podcast_entitlements` joined to an active product for the same podcast. A product grants access if `grants_premium_access = true` or the episode is explicitly linked through `cr_podcast_product_episode_access`. It then requires a matching `cr_podcast_premium_media` row and returns a storage path to the trusted Edge Function.

The deployed `premium-media-playback` endpoint uses this authorization path and is the preferred premium resolver to integrate after the premium product/episode/entitlement data is populated and tested.

### Remaining live function issues to review

1. `podcast-episode-playback` checks `status = 'published'` and `is_published = true`, and verifies the parent podcast is published, but it does not check `is_active = true`. The RSS feed, enclosure, chapters, and the proposed RLS policy do check active state. Add an `is_active` check in a reviewed Edge Function update before enabling the new public player.
2. `private.authorize_my_podcast_playback_impl` checks episode status but does not also check `is_published`, `is_active`, or parent podcast status. Current data has no inconsistent published rows, but the authorization predicate should be aligned with the public/RSS contract before premium playback is enabled.
3. `public.get_podcast_episode_for_viewer(uuid)` is SECURITY DEFINER and its execute ACL currently lists only `postgres` and `service_role`, not `authenticated`. The active `premium-media-url` function constructs a client with a user Authorization header and calls this RPC. That appears inconsistent with the RPC execute grant and may fail for ordinary authenticated callers. Treat `premium-media-url` as unverified/legacy; use `premium-media-playback` for the new client after its data and role tests pass.
4. The `podcast-episode-playback` function intentionally has gateway JWT verification disabled because it supports public free playback; its code manually validates a real user token before issuing private signed media URLs. Keep that internal validation if the function is revised.

Current database consistency snapshot:
- No `status = 'published'` episode has `is_published = false`.
- No `status = 'published'` episode has `is_active = false`.
- No published episode has an unpublished/missing parent podcast.
- No published episode currently has `access_level = 'premium'`.

### Premium readiness, corrected assessment

Premium playback code is deployed and includes a real entitlement RPC. However, the live data snapshot still shows 7 monetization product rows, 0 product-to-episode bindings, 0 entitlement rows, 0 premium media rows, 0 premium access events, and 0 objects in `podcast-premium`. Thus the code exists, but no live premium episode entitlement/media path is currently populated. Keep premium UI locked until products are intentionally bound to episodes, entitlements are created through the verified billing flow, media is uploaded, and the full role test matrix passes.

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
