# Phase 3.88 — Staging Project Onboarding and Identity Verification

**Status: BLOCKED — no zero-cost staging organization/project has been verified or created.**

## Verified account inventory (2026-12-07)

The connected Supabase account returned:

- Organization: **CrowRules Entertainment**
- Organization ID: `jnlvpisabaahpqsejaxz`
- Organization plan: **Pro**
- Existing project: `crowrulesentertainment`
- Existing project ref: `cevylpnoexugwgygvtgu`
- Existing project region: `us-west-2`
- Existing project status: `ACTIVE_HEALTHY`
- Existing PostgreSQL version: `17.11.0.011`

The connected account's project inventory returned only that existing project. This statement is limited to the connected account and does not prove that no other project exists in another account.

## Billing determination

Supabase's current billing documentation states that an organization has one plan for all projects and that projects in a Pro organization use dedicated compute. Its Billing FAQ describes additional projects in a Pro organization as starting at approximately **$10/month** on the default compute size. Therefore:

- **Do not create staging in the existing Pro organization.**
- **Do not create a Supabase development branch** as a zero-cost workaround; branches can incur compute and usage charges.
- Do not accept any project/branch quote above $0.
- Do not change the existing organization's subscription plan; that could affect the production project.
- Do not create or transfer any project without the user's explicit organization choice and a current cost check.

Reference: [Supabase billing FAQ](https://supabase.com/docs/guides/platform/billing-faq) and [About billing on Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase).

## Viable zero-cost path to investigate

A separate Supabase **Free-plan organization** is the potential route for a genuinely isolated staging project without adding compute charges to the existing Pro organization. This is not yet approved or verified.

Supabase documents a limit of two active Free projects across organizations where the account holder is an Owner or Administrator. Paused projects do not count toward that active-project limit. Eligibility therefore depends on the user's total Free-project quota across all relevant organizations and any Owner/Admin members' usage. A new Free organization does not guarantee that the account is eligible for another active Free project.

The available connected Supabase actions can list organizations/projects and create projects, but do not expose an organization-creation action. The user must create the separate Free organization in Supabase Dashboard if one is not already available, then reconnect/refresh the account so its exact organization ID appears in the connected organization inventory.

## Required onboarding sequence

### Gate 1 — choose and establish the organization

- [ ] User confirms the intended organization is a separate **Free** organization, not the existing Pro organization.
- [ ] If it does not already exist, user creates it in Supabase Dashboard and confirms its plan is Free.
- [ ] Connected-account organization inventory is refreshed.
- [ ] Exact new organization name and ID are captured.
- [ ] Existing production organization and project are confirmed unchanged.

### Gate 2 — verify zero-cost eligibility

- [ ] Confirm the new organization is on the Free plan.
- [ ] Confirm account eligibility for another active Free project under Supabase's cross-organization quota.
- [ ] Obtain a current project cost quote for the exact selected organization using the Supabase cost-check action.
- [ ] Proceed only if the returned project cost is exactly **$0** with no recurring or usage-based compute charge.
- [ ] If the quote is nonzero, unavailable, or ambiguous, stop. Do not create the project.

### Gate 3 — create and verify isolated staging

Only after Gates 1 and 2 pass and the user has selected the organization:

- [ ] Create a dedicated project named `crowrules-podcasting-staging` in the selected Free organization.
- [ ] Choose a supported US region appropriate to the user/application and record it.
- [ ] Verify the returned project ref differs from `cevylpnoexugwgygvtgu`.
- [ ] Poll project status until `ACTIVE_HEALTHY`; stop on `INIT_FAILED` or `REMOVED`.
- [ ] Verify plan, project ref, region, and current cost in the Dashboard.
- [ ] Keep all staging keys out of Git and browser code; use synthetic users/data only.
- [ ] Disable external email, notification, webhook, and distribution delivery.
- [ ] Do not apply migrations or run hosted authorization tests during onboarding.

## Stop conditions

Stop if the selected organization is Pro/Team/Enterprise, the project quote is nonzero, Free-project eligibility is exhausted, project identity matches production, the returned status is unhealthy, or the cost/plan cannot be independently confirmed. Do not switch the production organization's plan to make this work.

## Current result

| Check | Result |
|---|---|
| Connected organization identity | VERIFIED |
| Existing organization plan | VERIFIED — Pro |
| Existing production project identity | VERIFIED |
| Separate Free organization | NOT FOUND in connected inventory |
| Free-project quota eligibility | NOT VERIFIED |
| Zero-cost project quote for a Free organization | NOT AVAILABLE — no Free org selected |
| Staging project | NOT CREATED |
| Hosted schema/security inspection | NOT RUN |
| Production changes | NONE |

**Next required user decision:** select or create a separate Supabase Free organization for staging, then reconnect it so its organization ID can be verified and its project cost can be quoted. This phase does not authorize creating a project in the current Pro organization.
