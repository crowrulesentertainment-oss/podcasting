# Phase 3.77 — Supabase Deployment Environment Guards

**Status:** Guard module and CI contract tests added  
**Production deployment:** deny-by-default; no deployment performed  
**Staging deployment:** requires an explicitly identified, non-production project  
**Live Supabase access:** none

## What the guard does

`scripts/supabase-environment-guard.mjs` exports `validateSupabaseDeploymentEnvironment(env)`. It performs local validation only; it does not contact Supabase or read secrets from a provider.

Required inputs:
- `DEPLOYMENT_ENVIRONMENT`: exactly `staging` or `production`.
- `SUPABASE_URL`: canonical HTTPS project URL, `https://<project-ref>.supabase.co`.
- `SUPABASE_PROJECT_REF`: must match the URL hostname.
- `SUPABASE_PUBLISHABLE_KEY`: required and must not be an `sb_secret_` key or match a separately supplied service-role key.

Production safety:
- The known production ref is `cevylpnoexugwgygvtgu`.
- Staging rejects that production ref.
- Production requires the configured production ref and `ALLOW_PRODUCTION_DEPLOYMENT=true`.
- The approval flag is a deliberate operator gate, not an authentication mechanism. Protect it as a deployment-environment setting and require a human approval/review process before setting it.

Staging safety:
- Staging requires a non-production project ref and matching URL.
- An unknown, malformed, non-HTTPS, or mismatched project identity fails closed.
- A staging project must be separately provisioned and approved; this guard does not create or discover one.

## Example use in a deployment pipeline

Run this check before any build/deploy step that consumes Supabase environment configuration:

```js
import { validateSupabaseDeploymentEnvironment } from "./scripts/supabase-environment-guard.mjs";

const target = validateSupabaseDeploymentEnvironment(process.env);
console.info(`Validated ${target.environment} Supabase target: ${target.projectRef}`);
```

Do not print URLs with query parameters, API keys, access tokens, or other secret values. The function returns only the environment label and project ref.

## CI coverage

`supabase/tests/phase-3.77-supabase-environment-guard.test.ts` covers:
- valid staging project;
- production-ref rejection from staging;
- missing environment and mismatched project identity;
- production deny-by-default and explicit approval flag;
- secret/service-role key misuse as browser publishable key;
- malformed/non-HTTPS project URLs.

These tests use synthetic values and do not require project credentials.

## Integration boundary

This phase adds a reusable guard and tests; it does not wire it into a live deployment because no staging project has been approved or provisioned and the Pages workflow currently publishes the protected countdown site. Before wiring a deployment job, inspect its exact target, environment variables, and approval controls. Never place service-role/secret keys in browser bundles or Pages build artifacts.

The guard cannot prove that a key is genuinely publishable merely from its shape. Provider-side secret management and environment access controls remain necessary. For legacy JWT-format keys, do not decode or infer role claims in this helper; keep their provenance in trusted secret configuration.

## Explicit non-actions

No project was created, no paid resource was provisioned, no Supabase SQL or API was called, no secrets were read or configured, no Edge Function was deployed, no migration/grant/RLS setting changed, and no production deployment occurred. The protected root `index.html` was not modified.

## Phase conclusion

**Local deployment guard: IMPLEMENTED. CI verification: PENDING. Live deployment integration: NOT AUTHORIZED / NOT PERFORMED.**
