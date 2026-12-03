# Phase 2.13 — Production Schema Compatibility Audit & Remote Draft Deployment Readiness

**Status:** Read-only production audit completed; production-shaped PostgreSQL integration suite passed in GitHub Actions on commit `01dc1b7e7bb887645a8c17c439d4836d870320d5`.
**Branch:** `podcasting-2027`
**Production changes:** none. The audit queries are SELECT-only. The draft table/RPCs remain absent and the remote-draft feature flag remains disabled.

## Production compatibility findings

The live Podcasting schema is compatible with the proposed six-field draft payload:

| Draft field | Production episode column | Production type |
|---|---|---|
| `title` | `title` | text |
| `description` | `description` | text, nullable |
| `show_notes` | `show_notes` | text, nullable |
| `transcript` | `transcript` | text, nullable |
| `tags` | `tags` | text[] |
| `chapters` | `chapters` | jsonb |

The Creator Studio editor normalizes nullable text columns to empty strings, converts tags to a JSON string array, and parses chapters as a JSON array before calling the remote RPC. The browser API sends exactly the same six fields enforced by the SQL function.

The required relational targets exist: `podcast_episodes.id`, `podcast_episodes.podcast_id -> podcasts.id`, `auth.users.id`, and the creator/member relationships used by the permission helper. The proposed draft table's episode and user foreign keys align with the live schema.

## Authorization helper audit

The production `private.can_manage_podcast(uuid)` helper is owned by `postgres`, is SECURITY DEFINER, and checks:

- The podcast's `creator_id` against `private.ensure_podcast_creator()`, which resolves the signed-in user through `members.user_id` and an active `creators` profile.
- A manager collaborator in `podcast_creators` with matching `podcast_id`, `user_id`, and `can_manage = true`.

The helper and its creator-resolution dependency are both owned by `postgres`; authenticated has the currently observed helper execute privileges and schema usage. The proposed draft functions must be installed by the normal privileged migration owner so they can access the private table and invoke this helper as SECURITY DEFINER code. Confirm the resulting function owner and ACLs after any future isolated Supabase migration.

## Test-fixture correction

Phase 2.12's first fixture modeled creator/manager authorization with a simplified permission table. That was not an exact compatibility test. Phase 2.13 replaces it with the production relationship chain:

`auth.users -> members -> creators -> podcasts.creator_id`

and the real manager relationship through `podcast_creators.can_manage`. The fixture helper definitions mirror the inspected production SQL logic and SECURITY DEFINER/search_path settings. This closes the mismatch in the previous CI test while keeping all test data isolated.

## Read-only audit artifact

`supabase/drafts/20261203_episode_drafts.production_audit.sql` collects the checks for:
- Draft objects absent/present.
- Required episode columns and types.
- Foreign-key relationships.
- Authorization helper definitions, owner, settings, and ACL.
- Authenticated schema/helper privileges.
- Episode triggers.
- Table owners and RLS state.

It contains SELECT statements only and is safe for a read-only production review.

## Remaining deployment gates

1. Re-run the PostgreSQL 16 CI integration suite against the corrected production-shaped authorization fixture.
2. In a separately approved disposable Supabase environment, apply the draft migration and verify the actual function owner, private schema/table privileges, ACLs, RLS, and creator/manager/outsider/anonymous JWT behavior.
3. Confirm chapter JSON validation requirements and define a formal chapter object contract if stronger validation is required.
4. Run the remote-draft browser tests against that isolated Supabase environment with the feature flag enabled only in the test build.
5. Obtain separate explicit approval before applying any migration or enabling the feature flag in production.

**Deployment decision:** Not ready for production activation yet. The schema shape and helper contract are compatible, but the actual Supabase JWT/owner/privilege path still needs an isolated Supabase verification. No production schema, data, grants, policies, triggers, Auth, Storage, or feature flags were changed.
