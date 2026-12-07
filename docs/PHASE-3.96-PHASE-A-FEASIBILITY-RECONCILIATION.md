# Phase 3.96 — Phase A Feasibility Reconciliation

**Status: read-only feasibility reconciliation complete; hosted staging remains BLOCKED.**
**Canonical branch:** `main`
**Scope:** correct the staging decision record, reconcile the failed-branch evidence, and define the next repository-only baseline work.
**Hosted changes:** none. **Cost authorization:** none.

## 1. Canonical branch and project boundary

All future fixes, upgrades, documentation, tests, and CI changes for CrowRules Podcasting are to be committed directly to `main`. No work is to be developed on `podcasting-2027` or another branch unless the user explicitly changes this instruction.

The connected CrowRules Supabase organization remains the only Supabase account scope for this work. The known production project `cevylpnoexugwgygvtgu` is not a staging target. The Riehle Family organization and unrelated project references remain out of scope.

## 2. Cost decision — correct the prior proposal

The earlier suggestion to create `crowrules-podcasting-staging` in the existing Pro organization for approximately $10/month is **not approved and is inconsistent with the repository's established zero-cost gate**.

The controlling policy in Phases 3.87, 3.88, and 3.93 is:

- No project or branch with a nonzero or ambiguous cost.
- Do not create staging in the existing CrowRules Pro organization.
- Do not change the production organization's plan.
- A separate Free-plan organization is only a possible route, subject to account-wide active Free-project quota eligibility and a current exact $0 quote.
- Project creation requires separate explicit approval after organization identity, eligibility, and $0 cost are verified.

Until those checks pass, use only GitHub Actions disposable PostgreSQL 17 with synthetic fixtures. Do not incur recurring hosted compute charges.

## 3. Failed branch investigation — evidence and limits

The historical branch `podcasting-stripe-test` (ref `edvbmvfbujwicfvhkccx`) is not a suitable staging base.

Read-only migration inventory comparison:

| Evidence | Result |
|---|---:|
| Failed branch migration entries | 199 |
| Production migration entries | 1,736 |
| Exact version-and-name matches | 197 |
| Branch-only entries | 2 |
| Production entries absent from branch | 1,539 |

The two branch-only entries are:

- `20261120004642_branch_safe_replay_make_all_new_signups_creators_v2`
- `20261120004857_branch_forward_dependency_crowspace_memberships`

This establishes that the branch history is substantially behind production. It does not establish the original migration failure's SQL cause.

The branch's retained PostgreSQL logs cover approximately December 6–7 and contain no retained ERROR/FATAL/PANIC records. They do not reach the November 20 branch-specific migration events. The original failure statement therefore remains **NOT VERIFIED**. The branch must not be repaired or reused as staging.

## 4. Schema-baseline feasibility

The existing repository architecture records the following application-level mapping:

- Public show catalog: `public.podcasts`, application key `id`.
- Public episode projection: `podcast_public_episodes`, application parent field `podcast_id`.
- Existing listener playlists: episode-based `cr_podcast_playlists_v5` and `cr_podcast_playlist_items_v5`.
- Custom show collections: browser-local; no deployable server-side collection-sync migration or RPC is established by the repository inventory.

The code-level mapping does not prove live primary-key constraints, SQL types, or foreign keys. No deployable show-collection schema should be authored from assumptions. Existing episode playlists and community bookmarks must not be repurposed.

The repository already contains:
- a SELECT-only staging inventory query pack (Phase 3.84);
- a disposable PostgreSQL 17 verification harness and CI security contracts;
- a fail-closed environment guard;
- a staging identity, cost, and evidence gate.

These artifacts are the safe baseline. The next implementation step is repository-only: build a synthetic schema fixture that expresses the *minimum required application contract* and validates candidate migration/RPC semantics without pretending to mirror hosted Supabase. Label all inferred constraints as synthetic until a separately approved staging project supplies authoritative catalog evidence.

## 5. Next work sequence on main

1. Inspect existing collection-sync prototypes, SQL sketches, and disposable fixtures for overlap and contract drift.
2. Define a minimal synthetic catalog with a UUID show key, episode-to-show relation, and separate episode-playlist model; explicitly label it as a test fixture, not a claim about hosted schema.
3. Extend PostgreSQL 17 CI tests for show-collection ownership, parent-child integrity, idempotency, revision conflicts, tombstones, concurrency, and rollback.
4. Keep inspection SQL SELECT-only and keep environment guards rejecting production as staging.
5. Run the relevant GitHub Actions jobs and correct any failures on `main`.
6. Revisit hosted staging only if a separate Free organization is identified, the exact project quote is $0, quota eligibility is confirmed, and the user explicitly approves creation.

## 6. Explicit non-actions

- No Supabase project or branch created, repaired, paused, deleted, or modified.
- No hosted migration, schema, grant, RLS, Storage, Realtime, Auth, or Data API setting changed.
- No production database writes or production-as-staging inspection.
- No paid resource authorized or provisioned.
- No credentials, secrets, real user data, or production Storage objects copied.
- No feature activation or external notification/delivery enabled.

## 7. Phase A result

**Read-only feasibility and cost policy reconciliation: COMPLETE.**
**Failed-branch history divergence: VERIFIED.**
**Original failed SQL statement: NOT VERIFIED (retained logs do not cover the failure window).**
**Hosted staging identity and exact $0 eligibility: NOT VERIFIED.**
**Standalone staging creation: BLOCKED.**
**Repository-only synthetic baseline and CI expansion: NEXT.**

This phase is a decision/evidence correction. It does not authorize hosted provisioning or production changes.
