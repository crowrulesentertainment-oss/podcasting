# Phase 2.6 — Controlled Migration Test & Activation Gate

**Status:** Test plan and read-only verification package committed. No isolated database is currently available to run the migration.
**Production project:** `cevylpnoexugwgygvtgu` — untouched.
**Production feature flag:** `enableRemoteEpisodeDrafts: false`.

## Environment discovery

The connected Supabase account currently lists only the CrowRules production project. Its development-branch listing includes a branch named `podcasting-stripe-test` marked `MIGRATIONS_FAILED`; the associated project reference could not be retrieved (project lookup returned NotFound). It is not a healthy, usable test target and was not modified.

Creating a new Supabase project or development branch can incur charges. No new environment was created and no cost was incurred.

## Test gates

### A. Migration and catalog checks

1. Create or select a disposable Supabase environment with the required parent schema and helper function.
2. Apply `20261203_episode_drafts.sql` there only.
3. Run `20261203_episode_drafts.preflight.sql`.
4. Confirm all three RPC signatures exist and are SECURITY DEFINER.
5. Confirm authenticated can execute all RPCs and anon cannot.
6. Confirm the private draft table has no direct grants to anon, authenticated, or public.
7. Inspect each function's owner and effective privileges; verify it can access the private table and `private.can_manage_podcast` without granting clients direct table access.

### B. Authenticated role matrix

Use separate real test accounts and test podcasts. Do not use production users or episode content.

| Actor | Load own draft | Save own draft | Delete own draft |
|---|---:|---:|---:|
| Podcast creator | Allow | Allow | Allow |
| Manager collaborator (`can_manage=true`) | Allow | Allow | Allow |
| Non-member | Deny | Deny | Deny |
| Anonymous | Deny | Deny | Deny |
| Admin without creator/manager membership | Deny unless explicitly covered by the helper | Deny unless explicitly covered by the helper | Deny unless explicitly covered by the helper |

The admin row is intentionally not assumed to be authorized: the existing helper's actual semantics govern access.

### C. Payload validation

Confirm rejection of:
- Missing or extra keys.
- Nulls and wrong JSON types.
- Empty or overlong title.
- More than 50 tags or tags longer than 60 characters.
- More than 200 chapters.
- Payloads over 128 KB.
- Publication, scheduling, access, media, monetization, podcast reassignment, or other non-allowlisted keys.

Confirm valid minimal and fully populated editorial payloads are accepted.

### D. Concurrency and recovery

1. First save with expected version 0 returns version 1.
2. Second save with expected version 1 returns version 2.
3. A stale expected version fails with SQLSTATE 40001.
4. A stale episode `updated_at` fails with SQLSTATE 40001.
5. Two separate users' drafts for the same episode do not overwrite each other.
6. Reload returns only the current user's saved draft.
7. Delete removes only the current user's draft.
8. Failed remote save leaves browser-local recovery data intact.

### E. No lifecycle side effects

Record the episode row's `updated_at`, status, production stage, publication flags, and media linkage before a draft save. Verify they remain unchanged after save, reload, and discard. Confirm no episode UPDATE triggers, release notifications, badge events, or profile-stat changes were caused by a draft operation.

## Current blockers

- No healthy isolated Supabase test project is available.
- The existing Stripe test branch is failed/stale and was not reused.
- A new Supabase branch/project may incur cost; obtain and review the quote before creating one.
- No real JWT role-matrix or browser end-to-end tests have run.
- Production activation is prohibited until every gate above passes and the migration has been separately approved.

## Known implementation review item

The Phase 2.4 RPC's initial insert and conflict-update behavior depends on the expected draft version. Verify first-save (version 0), subsequent save, and stale-version behavior with actual PostgreSQL tests before accepting the migration. Also verify the function owner and schema privileges in the isolated environment.

## Next milestone — Phase 2.7

Resolve any migration test findings, tighten the SQL as needed, complete the browser end-to-end matrix with real test identities, and produce a signed-off activation checklist. Keep production remote draft mode disabled.
