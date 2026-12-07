# Phase 3.87 — Staging evidence readiness package

**Status: preparation complete; staging provisioning and hosted inspection are BLOCKED pending an explicitly approved, dedicated staging project.**

## Purpose

Phases 3.81–3.83 exercise representative authorization behavior in disposable PostgreSQL. Phases 3.84–3.86 prepare and reconcile the live-inspection package and its CI contracts. This phase makes the handoff to a real staging environment operationally repeatable without treating synthetic tests or repository references as proof of hosted security.

## Environment discovery result (2026-12-07)

The connected Supabase account's project listing returned one project: `cevylpnoexugwgygvtgu` (`crowrulesentertainment`), which is the known production project. No separate staging project appeared in that account listing. This is not proof that no staging project exists in another account or organization.

**Decision: do not query production as a substitute, do not create a project, and do not create a paid branch or recurring resource.** Provisioning requires a separately approved, dedicated staging project and confirmation that its quoted cost is zero under the selected plan. If the provider presents any nonzero cost or paid upgrade, stop without proceeding.

## Staging project acceptance requirements

Before any hosted inspection, record and independently verify:

- [ ] Project is dedicated to CrowRules Podcasting staging and is not shared with production or another CrowRules division.
- [ ] Exact project ref is recorded and is not `cevylpnoexugwgygvtgu`.
- [ ] Organization/account owner and region are recorded.
- [ ] Project status is healthy and PostgreSQL major version is recorded.
- [ ] Plan and quoted recurring/usage cost are confirmed as $0; no paid branch, compute add-on, or recurring worker is enabled.
- [ ] Staging URL and keys are stored only in the approved secret manager or local untracked environment; never committed or copied into browser assets.
- [ ] Staging Auth uses synthetic test identities only. Disable or isolate external email/SMS delivery and configure non-delivering test behavior.
- [ ] No production users, production data, production Storage objects, or production credentials are copied into staging.
- [ ] Any outbound webhook, email, RSS distribution, analytics, or notification side effect is disabled or routed to a controlled sink.
- [ ] Backups/export and reset expectations are understood before test fixtures are created.

If any requirement cannot be met, mark the environment **NOT READY** and stop.

## Identity and evidence manifest

Create one evidence folder for the staging run and record:

| Field | Required value |
|---|---|
| Evidence run ID | Unique human-readable run label |
| Project ref | Exact Supabase ref, never only the display name |
| Production exclusion | Explicit comparison against `cevylpnoexugwgygvtgu` |
| Project status / PG version | Dashboard/provider result |
| Plan / cost | Plan name and $0 confirmation |
| Inspection identity | Role and synthetic subject only; no token or key |
| Started / completed | UTC timestamps |
| Repository revision | Full Git commit SHA under test |
| Migration inventory | Exact applied migration versions, plus unapplied list |
| Evidence files | Sanitized SQL output, dashboard captures, test log references |
| Result | PASS / FAIL / NOT RUN / NOT VERIFIED |

Never place passwords, access tokens, JWTs, API keys, connection strings, personal data, or raw production exports in the evidence folder or issue comments. Keep the exact project ref visible in every evidence record so results cannot be accidentally attributed to another environment.

## Ordered execution plan after approval

### Gate A — verify identity and isolation

1. Independently open the Supabase Dashboard project and compare its exact ref with the manifest.
2. Confirm it is not the known production ref and that its plan/cost remains $0.
3. Confirm all test accounts and data are synthetic.
4. Confirm notification, email, webhook, RSS distribution, and other external side effects cannot reach real recipients.
5. Record the repository commit and current migration inventory.
6. Stop if the project identity, cost, isolation, or migration history is ambiguous.

### Gate B — read-only schema and authorization inventory

1. Use `supabase/tests/phase-3.84-read-only-staging-inventory.sql` only against the approved staging ref.
2. Confirm the query runs in a read-only transaction and rolls back.
3. Complete `supabase/tests/phase-3.84-staging-evidence-worksheet.md`.
4. Reconcile all 30 objects in `docs/PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md` against actual relation types, owners, RLS/FORCE RLS, grants, policies, dependencies and definitions.
5. Capture Data API exposed schemas from the Dashboard. Separately verify Storage API behavior and Realtime private-channel authorization; catalog SQL alone does not prove either.
6. Mark every missing, inaccessible, renamed, or ambiguous object NOT VERIFIED. Do not apply migrations or remediate during this gate.

### Gate C — migration review before any staging write

1. Compare the staging migration history with the repository migration directory.
2. Identify already-applied, missing, and divergent versions; do not blindly replay historical migrations.
3. Review each candidate migration's dependencies, privileges, triggers, data effects, and rollback/forward-recovery plan.
4. Confirm the migration does not enable live notification delivery or production integrations.
5. Obtain separate explicit approval for any staging schema write. This package itself authorizes no migration.
6. If approved, apply only the reviewed migration sequence to staging and capture the exact version/result. Re-run Gate B afterward.

### Gate D — synthetic positive and negative authorization tests

Use two ordinary synthetic users (A and B), one synthetic administrator, and anonymous access. Never use a real account.

- Verify intended public published catalog reads succeed; draft/private data and protected fields remain inaccessible.
- Verify A can access only A's listener-owned data; B cannot read or mutate A's rows by UUID, URL substitution, filter, or forged owner ID.
- Verify owner/author/recipient IDs cannot be spoofed or transferred on insert, upsert, or update.
- Verify child rows cannot be attached to another user's playlist, show, circle, post, or event.
- Verify private-circle membership and moderator/admin role boundaries.
- Verify active-admin operations succeed only for the intended privileged identity; ordinary, anonymous, and revoked identities fail.
- Verify Storage own-path operations and foreign/guessed-path denials through the Storage API, including overwrite behavior.
- Verify Realtime row visibility and private Broadcast/channel authorization independently.
- Verify views and RPCs with altered IDs/arguments, invoker/definer behavior, function owner, fixed search_path, and least-privilege EXECUTE grants.
- Verify editorial outbox access is denied to anon/authenticated and restricted to the intended trusted worker role; inspect trigger and function privileges without sending notifications.

Every negative case must be paired with a positive control. A zero-row UPDATE alone is not proof of denial; capture the successful owner control, affected-row count, and relevant policy/grant evidence.

### Gate E — results and sign-off

For each test, record object/surface, synthetic role, expected result, actual result, response/SQLSTATE, affected-row count, policy/grant evidence, artifact reference, and PASS/FAIL/NOT RUN. Any missing evidence is NOT VERIFIED.

A staging security gate is complete only when:
- all 30 matrix objects are reconciled to live staging objects or explicitly dispositioned;
- the full read-only inventory and Dashboard-only settings are captured;
- positive and negative tests pass for every applicable surface;
- Storage and Realtime API tests are recorded separately;
- no unexplained privilege, policy, view, function, or schema drift remains;
- the test fixtures are removed or the staging reset is documented; and
- a reviewer records the exact commit and staging project ref.

## Stop conditions

Stop immediately on production-ref match, uncertain identity, nonzero cost, missing isolation, real-user data, unexpected migration drift, insufficient catalog visibility, unexplained privilege, any unintended external delivery, or a test that would mutate production. Do not continue by guessing.

## Current status

- Connected-account project inventory: one known production project; no staging project listed.
- Dedicated staging identity: **NOT VERIFIED**.
- Cost-free staging availability: **NOT VERIFIED**.
- Hosted inventory and authorization tests: **NOT RUN**.
- Production schema, grants, policies, secrets, and activation: **UNCHANGED / NOT TOUCHED**.

This is a readiness package, not a claim that staging exists or that hosted security has passed.
