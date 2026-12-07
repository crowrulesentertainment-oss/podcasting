# Phase 3.76 — Staging Environment Decision Package

**Status:** Environment specification prepared; no project provisioned  
**Implementation decision:** NO-GO until the user explicitly approves a dedicated staging project  
**Cost constraint:** No paid Supabase branch, paid project, or unapproved recurring service  
**Production impact:** none

## Decision summary

A separate Supabase project is the preferred staging boundary for Listener Studio collection sync. It must be isolated from the existing production project and use synthetic test data only. The connected account inventory previously returned only the production project; it did not show a staging project.

The proposed project name `crowrules-podcasting-staging` is a label suggestion only. It has not been created or reserved. Use a separate free-tier project only if the current Supabase plan, region, and quotas support the required test workflow. If a free project is unavailable or insufficient, stop and present the cost/feature constraint for explicit approval. Do not silently create a paid project, hosted branch, or additional subscription.

## Non-negotiable environment boundaries

| Boundary | Requirement |
|---|---|
| Project identity | Separate project ref and database from production |
| Project owner | User-approved Supabase organization/account |
| Region | Prefer the production region `us-west-2` for comparable behavior, subject to available free-tier options and explicit approval |
| Database | Independent staging database; never point staging code at production |
| Data | Synthetic shows, episodes, listeners, collections, and tokens only; no production user data copied |
| Credentials | Separate staging URL and publishable key; server secrets stored only in staging function secrets, never Git |
| Auth | Separate staging Auth users and redirect allow-list; no production callback URLs |
| Email | Disable or safely capture outbound email until a staging delivery path is explicitly configured |
| Storage | Separate buckets and policies; no shared production storage |
| Deployments | Explicit staging target selection; no implicit production deploy |
| Backups | Confirm available backup/restore capability before schema work; document free-tier limitations |
| Billing | No paid upgrade, paid branch, or usage commitment without approval |

## Proposed project profile (not provisioned)

- Suggested name: `crowrules-podcasting-staging`
- Purpose: isolated integration and acceptance testing for Listener Studio cross-device show collections.
- Region: `us-west-2` if available and suitable.
- Plan: free tier only if current limits support the required testing and retention.
- Database: current supported PostgreSQL version selected by Supabase at project creation; record the actual version before migration design.
- Auth: email/password or approved test providers only; synthetic accounts.
- Data API: document enabled state and exposed schemas before adding any object.
- Functions: deploy only the reviewed staging sync endpoint after database/Auth gates pass.
- Rate limit store: dedicated staging-only store if the design requires a shared external limiter; do not reuse production credentials or resources.

Nothing in this profile is an authorization to create the project.

## Provisioning approval checklist

Before provisioning, confirm all of the following:

1. The target Supabase organization/account is the intended one.
2. The user approves a new dedicated staging project.
3. The current free-tier availability, inactivity/pausing behavior, database/storage quotas, egress limits, and backup/restore limitations are acceptable.
4. The selected region is available on the chosen plan.
5. The project name and purpose are understood as staging-only.
6. No paid plan, hosted branch, or other paid resource is required or will be created.
7. The project ref can be clearly distinguished from production in deployment configuration and operator runbooks.

If any requirement cannot be met at no cost, stop and request a separate explicit decision.

## Configuration and isolation checklist after approval

### Identity and credentials
- Record the staging project ref, project URL, region, PostgreSQL version, and creation date in a private operator record.
- Keep the staging publishable key separate from production and only in staging environment configuration.
- Keep any server-only staging secret in the staging function's secret store; never commit it or put it in browser code.
- Add an environment guard so a staging deployment refuses the production project ref.
- Add a separate guard so production deploy workflows cannot consume staging credentials.

### Authentication
- Configure staging site URL and redirect allow-list to staging origins only.
- Use synthetic test accounts and test identities.
- Verify authenticated, anonymous, expired-token, and account-isolation behavior.
- Do not send real users through staging login or use production OAuth credentials unless a separately approved provider configuration is established.

### Data and schema
- Start with an empty staging database and synthetic catalog fixtures.
- Run Phase 3.73 SELECT-only inventory before any migration.
- Confirm the `podcasts.id` primary key/type and actual episode-source foreign key before drafting collection references.
- Review exposed schemas, grants, default ACLs, RLS policies, ownership, and function privileges.
- Keep listener collection base tables in a non-exposed schema if the reviewed design supports that model; expose only the minimum reviewed RPC transport.
- Do not repurpose episode playlist or discovery bookmark tables.

### Delivery and operations
- Disable real outbound notification delivery or route it to a safe test sink.
- Use staging-only storage buckets and synthetic objects.
- Verify logs do not expose bearer tokens, service credentials, or private listener content.
- Record a rollback plan and test restoration before any migration.
- Ensure all CI disposable PostgreSQL tests remain independent of this project.

## Environment variable separation

Use separate deployment environments rather than a shared variable set:

| Variable | Browser staging | Server staging | Production |
|---|---|---|---|
| Supabase project URL | Staging URL | Staging URL | Production URL |
| Publishable/anon key | Staging key | Staging key | Production key |
| Service-role/secret key | Never | Only if a separately reviewed operation truly requires it; collection sync design must not rely on it | Never in browser |
| Sync endpoint URL | Staging endpoint only | Staging endpoint only | Production endpoint only after separate approval |

The collection sync design continues to require per-request user-scoped authorization and must not use a service-role key to bypass RLS.

## Go/no-go gates after provisioning

| Gate | GO evidence |
|---|---|
| Environment isolation | Staging ref is distinct; deployment guard rejects production ref |
| Catalog mapping | Actual PK, SQL type, and source-table FK confirmed with catalog queries |
| API exposure | Dashboard exposed-schema and Data API settings recorded |
| Privileges | Effective schema, table, routine, PUBLIC, inherited-role, and default ACL review complete |
| RLS | Owner-scoped policies and adversarial two-user tests pass |
| Auth | Verified JWT and anonymous/expired-token rejection tests pass in staging |
| Transaction | Idempotency, optimistic revision, tombstone, and rollback tests pass |
| Rate limit | Shared limiter, multi-instance behavior, and fail-closed outage behavior proven |
| Operations | Backup/restore and rollback rehearsed; no secrets in repository or browser |
| Product | Browser sync remains off until staging acceptance and separate production approval |

Any failed or unknown gate means NO-GO.

## What is not authorized by this package

This document does not authorize project creation, paid usage, hosted branches, database migrations, SQL execution, grants, RLS changes, Data API changes, Auth changes, Edge Function deployment, secret configuration, email delivery, or production activation. It does not alter the protected countdown landing page.

## Phase conclusion

**Staging environment specification: COMPLETE. Provisioning: NOT AUTHORIZED / NOT PERFORMED.**

The next concrete action requires explicit approval of a dedicated staging project and confirmation that it can be provisioned within the no-paid-resource constraint. Once available, perform the Phase 3.73 read-only inventory first; do not begin migrations before its results are reviewed.
