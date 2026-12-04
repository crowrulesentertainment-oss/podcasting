# Phase 2.36 — Candidate Public Catalog Grants & Episode Visibility Design

**Status:** Read-only compatibility audit complete; existing migration draft reviewed; candidate-specific validation plan documented. No migration applied.
**Branch:** `podcasting-2027`
**Production decision:** NO-GO. Production Supabase was queried read-only only.

## 1. Objective and decision

Translate the Phase 2.33 security findings into a narrowly scoped, reversible candidate remediation for public podcast/show/episode reads. Preserve authenticated creator and administrator access, existing RSS and playback service contracts, and the current public catalog experience.

The repository already contains a substantial Phase 1.8 draft:
- `supabase/drafts/20261203_public_catalog_hardening.sql`
- `supabase/drafts/20261203_public_catalog_hardening.rollback.sql`
- `supabase/drafts/20261203_public_catalog_hardening.verify.sql`

Do not create a second competing migration. Phase 2.36 reviews and refines the existing draft as the canonical candidate proposal. It remains under `supabase/drafts/`, outside `supabase/migrations/`, and is not applied to production.

## 2. Fresh production observations (read-only)

The connected project was identified as `cevylpnoexugwgygvtgu`, PostgreSQL 17.11.

### Relevant schema facts

- `podcasts.id` and `podcast_episodes.id` are UUID primary keys.
- `podcast_episodes.podcast_id` is a non-null FK to `podcasts.id` with cascade delete.
- `podcast_episodes.access_level` is non-null, defaults to `free`, and is constrained to `free` or `premium`.
- `podcast_episodes.status` is constrained to `draft`, `review`, `scheduled`, `published`, or `archived`.
- `is_published` and `is_active` are non-null booleans, both default false/true respectively.
- Sensitive episode fields include `audio_url`, `video_url`, `media_asset_id`, `production_stage`, and YouTube processing/upload/approval metadata.
- Sensitive podcast fields include `author_email`, `social_links`, `production_status`, `help_needed`, and other operational metadata.

### Confirmed anonymous privileges

The fresh column-ACL query found anonymous SELECT on all inspected columns of both base tables, including:
- `podcasts.author_email` and `podcasts.social_links`
- `podcast_episodes.audio_url`, `video_url`, `media_asset_id`, `production_stage`, and YouTube status/approval fields

Authenticated column SELECT was also present and is intentionally not modified by the Phase 1.8 draft.

### Current row policies

- Public podcast policy permits anonymous rows when `podcasts.status = 'published'`.
- Public episode policy currently requires only `status = 'published'` and a published parent podcast.
- Separate authenticated creator read/insert/update/delete policies use `private.can_manage_podcast(...)`.
- Separate authenticated admin policies remain present.

The public episode policy is therefore missing explicit `is_published`, `is_active`, and `access_level = 'free'` conditions.

## 3. Application compatibility review

### Current 2027 public catalog

`assets/js/catalog.js` selects explicit podcast and episode projections. It does not select `audio_url`, `video_url`, `media_asset_id`, `author_email`, processing status, production stage, or private Storage paths.

Its episode query filters:
- `status = published`
- `is_published = true`
- `is_active = true`
- `access_level = free`

It fetches only episodes belonging to the selected published podcast IDs. The Listen action calls the existing `podcast-episode-playback` Edge Function with an episode ID and accepts only an HTTPS URL returned by that function. This is compatible with the intended public field allowlist and secure playback boundary.

### Creator workspace

`assets/js/creator-workspace.js` is a distinct authenticated management workflow. It uses the shared Supabase client and its draft/workspace API. The Phase 1.8 draft leaves authenticated grants and creator/admin policies unchanged. Its role checks and RLS remain separate from anonymous catalog access.

### Legacy compatibility is not yet fully closed

The Phase 1.7/1.8 historical dependency map identifies additional legacy callers:
- `assets/js/listening.js`
- `assets/js/rankings.js`
- `assets/js/app.js`
- RSS feed, enclosure, and chapters Edge Functions
- secure playback Edge Function
- Creator Studio and distribution modules

The historical map is a dependency record, not proof that every historical module is currently deployed or used. The current branch's safe catalog query alone is not sufficient evidence to apply the production ACL change. Each deployed/active consumer must be checked against the exact projection and playback contract before activation.

RSS and media playback should remain server-side. Do not replace them with direct public reads of audio URLs.

## 4. Canonical candidate migration scope

Retain the existing Phase 1.8 draft as the starting point, subject to the following review items before any candidate execution:

1. Keep anonymous privileges as explicit public-field allowlists on `shows`, `creators`, `podcasts`, `podcast_episodes`, and `podcasting_profiles`.
2. Confirm all public projections across currently deployed clients fit those allowlists.
3. Ensure anonymous cannot select `author_email`, `social_links`, episode audio/video URLs, media asset IDs, production stage, or YouTube processing metadata.
4. Replace the episode public row predicate with published + explicitly published + active + free + published-parent requirements.
5. Preserve the separate authenticated creator and admin policies; do not replace them with the public policy.
6. Preserve authenticated grants and existing Auth/session behavior.
7. Keep Storage buckets and Storage policies unchanged in this phase. Object-to-episode mapping and legacy `podcast-audio` compatibility remain separate work.
8. Keep all SQL in `supabase/drafts/` until a candidate database that matches the verified schema is available.

### Important ACL verification refinement

Before accepting the draft, inspect both table-level and column-level ACLs. A table-level `REVOKE ALL` does not by itself prove that every separately granted column privilege has been removed. The candidate verification suite must enumerate effective privileges for every column, not only test a short sensitive-column list.

The existing rollback restores broad historical table grants and the prior public episode policy. Before any candidate run, compare the rollback grants against the exact pre-run ACL snapshot, including PostgreSQL 17 privilege types and any column-level grants. Do not treat a rollback script as safe merely because it executes without error.

## 5. Required candidate regression matrix

Run only against a disposable PostgreSQL 16+ database or an explicitly isolated Supabase candidate project—not the production project.

| Actor/scenario | Expected result |
|---|---|
| Anonymous selects approved podcast metadata | Allowed only for published podcast rows |
| Anonymous selects podcast author email/social links | Permission denied |
| Anonymous selects approved episode metadata | Allowed only for eligible free episodes |
| Anonymous selects audio/video URL, media asset ID, production stage, YouTube internals | Permission denied |
| Anonymous reads draft/review/scheduled/archived episode | No row |
| Anonymous reads inactive or not-explicitly-published episode | No row |
| Anonymous reads premium episode | No row |
| Anonymous reads episode under unpublished parent | No row |
| Authenticated owner/manager reads managed drafts | Preserved by existing creator policy and grants |
| Unrelated authenticated listener reads another creator's draft | Denied |
| Authenticated admin path | Preserved and independently verified |
| RSS feed/enclosure/chapters | Existing server-side published/free/active behavior remains intact |
| Playback Edge Function | Remains the only browser playback URL resolver |
| Rollback | Restores exact pre-test ACL and policy snapshot |

The Phase 2.35 synthetic SQL matrix is useful as a contract test, but it does not apply the Phase 1.8 SQL to the real Podcasting table definitions. A schema-shaped disposable fixture and actual PostgREST role tests remain required.

## 6. Edge Function and premium access boundaries

Historical audit notes indicate the standard playback function must be checked for an `is_active` condition and published-parent enforcement. Premium playback and entitlement authorization require separate verification. This phase does not modify Edge Functions, premium entitlement records, Storage object ACLs, or premium feature flags.

Do not enable premium UI or playback based on this catalog migration.

## 7. Candidate readiness checklist

- [x] Reconfirm live podcast and episode column types, constraints, policies, and effective anonymous column grants (read-only).
- [x] Confirm current 2027 catalog uses explicit safe projections and calls the playback Edge Function.
- [x] Review the existing Phase 1.8 migration, rollback, and verification drafts.
- [x] Identify the legacy RSS, playback, rankings, and listening compatibility gates.
- [ ] Inventory which legacy browser modules and Edge Functions are currently deployed/active.
- [ ] Refine draft ACL cleanup to account for column-level grants and verify exact PostgreSQL 17 rollback symmetry.
- [ ] Build a schema-shaped disposable fixture for the exact Phase 1.8 migration and rollback.
- [ ] Test public and authenticated PostgREST queries against the candidate schema.
- [ ] Verify RSS and playback compatibility using deployed function source/configuration.
- [ ] Obtain explicit separate approval before any production change.

## 8. CI evidence and current status

The canonical Candidate Validation run for commit `eba8b5d6cf7f6f7e1240c8a1a7c959795accf480` is:
https://github.com/crowrulesentertainment-oss/podcasting/actions/runs/47253597623

At the time of this document update:
- Disposable PostgreSQL integration, security, and rollback job: **passed**.
- Creator Studio desktop/mobile Playwright job: **still running**.

The PostgreSQL pass validates the Phase 2.35 harness, including the synthetic security matrix. It does not yet validate the existing Phase 1.8 draft against production-shaped schema.

## Decision

**Production remains NO-GO.** Phase 2.36 completes the read-only schema and compatibility review and establishes the candidate refinement plan. No production DDL, DML, grants, RLS, Storage, Auth, Edge Function, secret, or configuration changes were made.
