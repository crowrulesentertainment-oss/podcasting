# Phase 3.93 — CrowRules-Only Staging Strategy and Zero-Cost CI Expansion

**Status: CI-only strategy and contract gate. Hosted staging remains BLOCKED. No Supabase project, branch, or paid resource is created.**

## Verified environment boundary

| Resource | Verified value |
|---|---|
| Organization | CrowRules Entertainment |
| Organization ID | `jnlvpisabaahpqsejaxz` |
| Organization plan | Pro |
| Existing production project | `crowrulesentertainment` |
| Production project ref | `cevylpnoexugwgygvtgu` |
| Production region | `us-west-2` |
| Production status at last read-only check | `ACTIVE_HEALTHY` |

The separate project ref `mezfougtbzbiuvthijpx` was not accessible through either connected Supabase account. It is not a verified project under the connected CrowRules organization and is NOT a staging target. The Riehle Family organization/account is outside this project's scope and must not be used.

## Decision: no hosted staging project in this phase

- Continue using the existing CrowRules Entertainment Supabase account only for read-only identity and project verification.
- Do not create another Supabase project or branch in the Pro organization.
- Do not transfer, pause, delete, rename, or modify the production project.
- Production must never be used as a staging substitute.
- Hosted staging remains BLOCKED until a permitted zero-cost route is independently verified and explicitly approved. This phase does not authorize provisioning.
- Any future hosted staging proposal must identify the exact organization and project, verify account/project quota eligibility, obtain a current project cost quote of exactly $0, and receive explicit user approval before creation.

## Zero-cost CI expansion

Use the existing GitHub Actions workflow and its disposable PostgreSQL 17 service as the test database. This is the approved zero-cost rehearsal boundary for this phase.

The CI suite should continue to cover:

1. Disposable two-user RLS ownership and cross-user denial.
2. Published catalog visibility versus creator-private drafts.
3. Storage path and owner isolation using SQL policy fixtures.
4. Realtime SELECT-policy visibility semantics, without claiming websocket transport verification.
5. SECURITY INVOKER RPC execution and least-privilege grants.
6. Collection-sync idempotency, revision conflicts, tombstones, concurrency, and rollback.
7. Staging inventory SQL remaining SELECT-only.
8. Environment guard rejection of production as a staging target.

Fixtures must use synthetic identities and synthetic data only. Database harnesses run against the ephemeral GitHub Actions postgres:17 service and roll back or remove their fixture schemas. No hosted Supabase credentials are required for these jobs. No live Auth or Storage requests are made.

## Explicit limits

Disposable PostgreSQL tests validate representative SQL semantics; they do not prove deployed Supabase RLS, Data API exposure, Auth behavior, Storage API authorization, Realtime websocket authorization, or Edge Function behavior. These hosted contracts remain NOT VERIFIED until an approved staging target exists.

The CI expansion must not add Supabase secrets, production credentials, service-role keys, live project URLs, deployment steps, or network tests against hosted Supabase.

## Production and cost safeguards

- No migrations applied to hosted Supabase.
- No schema, RLS, grants, views, publication, or Storage settings changed.
- No Edge Function deployment.
- No secrets or environment variables changed.
- No notification delivery or scheduler activation.
- No new project or branch created.
- No cost confirmation accepted.
- Production changes: NONE.

## Acceptance gates

| Gate | Required result |
|---|---|
| Canonical development branch | `main` |
| Supabase organization scope | CrowRules Entertainment only |
| Production project | Read-only; never staging |
| Riehle Family account | Out of scope |
| Unverified project ref `mezfougtbzbiuvthijpx` | Excluded |
| Hosted staging | BLOCKED |
| CI database | Disposable PostgreSQL 17 |
| Test identities/data | Synthetic only |
| Hosted credentials in CI | None |
| Future hosted staging quote | exactly $0 |
| Project creation | Separate explicit approval required |

**Result:** proceed with CI-only security and integration rehearsals. Do not claim hosted staging readiness or live Supabase authorization acceptance.
