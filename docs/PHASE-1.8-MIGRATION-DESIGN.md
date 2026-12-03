# Phase 1.8 — Public Catalog Hardening Migration Draft

**Status:** SQL draft and rollback prepared; NOT applied.
**Target project:** `cevylpnoexugwgygvtgu`
**Draft location:** `supabase/drafts/` (intentionally outside `supabase/migrations/`)
**Production changes:** none

## Files created

- `supabase/drafts/20261203_public_catalog_hardening.sql` — candidate migration.
- `supabase/drafts/20261203_public_catalog_hardening.rollback.sql` — restores the observed pre-migration anonymous grants and episode policy.
- `supabase/drafts/20261203_public_catalog_hardening.verify.sql` — read-only checks for a test project or an approved post-deployment verification.

These files are deliberately stored under `supabase/drafts/`, not the Supabase CLI migration directory. They will not be included in a normal `supabase db push` migration sequence unless deliberately moved after review.

## What the draft changes

### 1. Anonymous table privileges become explicit allowlists

The live ACL inspection found direct anonymous table grants on:
- `shows`
- `creators`
- `podcasts`
- `podcast_episodes`
- `podcasting_profiles`

Some tables also carried unnecessary anonymous privileges such as TRUNCATE, TRIGGER, REFERENCES, and PostgreSQL 17 MAINTAIN. `podcasting_profiles` additionally had anonymous INSERT, UPDATE, and DELETE grants even though its write RLS policies are scoped to authenticated users.

The draft revokes all table-level privileges from `anon`, then grants only selected public SELECT columns. The allowlists intentionally omit:
- Podcast author email and internal/social metadata
- Episode audio/video URLs, media asset IDs, storage paths, production stage, and YouTube processing fields
- Creator member linkage and creator codes
- Profile write privileges

The authenticated role's existing grants are not changed. Creator and admin RLS policies remain intact.

### 2. Episode public visibility is narrowed

The draft replaces `podcast_episode_public_read` with a free-public policy requiring all of:
- `status = 'published'`
- `is_published = true`
- `is_active = true`
- `access_level = 'free'`
- Parent podcast `status = 'published'`

The policy still permits both anonymous and authenticated listeners to read free published episodes. Separate creator, collaborator, and admin policies remain unchanged.

Premium subscriber metadata access is not added in this draft. The live project already has an active `premium-media-playback` Edge Function that calls `authorize_my_podcast_playback` and checks active entitlements against product/episode bindings. However, the live model currently has product rows but no episode bindings, active entitlements, premium media rows, or premium bucket objects. Keep premium UI locked until that existing path is populated and tested. The separate `premium-media-url` endpoint appears to call a SECURITY DEFINER RPC whose execute grant excludes authenticated users; do not use that legacy endpoint without resolving the mismatch.

### 3. Storage is intentionally unchanged

The live URL-to-object audit found 10 published/free episodes whose audio URLs map to existing public objects:
- 7 in `crowrules-podcast-published`
- 3 in `podcasting`

Four other published episodes use YouTube URLs. The legacy `podcast-audio` bucket has one root object not referenced by current episode audio URLs, and its broad anonymous SELECT policy is a separate legacy cleanup item.

The draft does not move objects, rewrite episode URLs, alter bucket public/private flags, or change Storage policies. This avoids breaking current published feeds and player links.

## Required frontend work before applying

The historical public modules currently select fields that this migration intentionally removes from anonymous access. They must be refactored first:

| Historical module | Required change |
|---|---|
| `assets/js/catalog.js` | Use only the public column allowlists; remove `audio_url` from public catalog selects |
| `assets/js/listening.js` | Resolve playback through `podcast-episode-playback` for both external and Storage audio; stop selecting `audio_url` and `media_asset_id` publicly |
| `assets/js/rankings.js` | Resolve playback through the playback function; remove public `audio_url` selection |
| New Discover/detail pages | Use the same public projections and playback resolver |
| `assets/js/creator-studio.js` | No public projection reuse; authenticated creator queries remain separate |
| RSS Edge Functions | Continue using server-side credentials and the current published/free filters |

The new 2027 shell is not yet connected to these public queries, so this migration must not be applied until the new public catalog client and legacy compatibility plan are tested together.

## Pre-application gates

- [ ] Inventory all external/current production consumers of the affected tables and fields.
- [ ] Refactor legacy public catalog, listening, and ranking clients to stop selecting hidden fields.
- [ ] Test public free episodes, parent-podcast filtering, and draft exclusion.
- [ ] Test creator owner, collaborator, and admin reads/writes.
- [ ] Test signed-out and signed-in listener library flows.
- [ ] Test RSS feed, enclosure, and chapters for current public episodes.
- [ ] Update and verify `podcast-episode-playback` to require `is_active = true` as well as published status and parent podcast status.
- [ ] Align `private.authorize_my_podcast_playback_impl` with `is_published`, `is_active`, and published parent checks before enabling premium playback.
- [ ] Test the active `premium-media-playback` endpoint with allowed and denied entitlement cases; do not use `premium-media-url` until its RPC execute-grant mismatch is resolved.
- [ ] Confirm public profile fields and profile UI compatibility.
- [ ] Run the verification SQL on a non-production project or isolated test database.
- [ ] Review the rollback SQL and confirm it restores the observed current ACLs.
- [ ] Obtain explicit approval before applying to production.

## Test expectations

| Check | Expected result |
|---|---|
| Anonymous selects podcast title/artwork | Allowed for published podcast rows |
| Anonymous selects podcast author email | Denied at column privilege layer |
| Anonymous selects episode title/chapters | Allowed for published + active + free episodes |
| Anonymous selects episode audio URL/media asset ID | Denied at column privilege layer |
| Anonymous reads draft episode | No row |
| Anonymous reads premium episode | No row |
| Signed-in creator reads own draft | Allowed by existing creator policy |
| Signed-in collaborator with management permission reads managed draft | Allowed by existing creator policy |
| Unrelated signed-in listener reads another creator's draft | Denied |
| Signed-in listener plays free private derivative | Only through the live `podcast-episode-playback` function's token, ownership, and signed-URL checks |
| Anonymous writes a podcasting profile | Denied |
| RSS endpoint reads published/free audio | Continues server-side; unaffected by anon grants |

## Edge Function alignment gate

The live Edge Function audit found that the standard playback resolver does not currently check `is_active`, while the public RSS endpoints do. The premium authorization implementation checks episode status and entitlement but should also verify `is_published`, `is_active`, and the parent podcast's published status. These are separate server-side function updates; the catalog migration does not modify Edge Functions. Keep the draft unapplied until those changes are reviewed and tested. The active `premium-media-playback` endpoint is the preferred premium resolver; the legacy `premium-media-url` path is unverified because its called RPC's execute ACL does not include `authenticated`.

## Decision

The first catalog-hardening migration is now drafted with a rollback and verification script. It is not ready for production application until the public legacy modules are refactored and the consumer inventory/test gates are complete. No production SQL was executed.
