# Phase 3.10 — Notification Security & Abuse-Resistance Review

## Changes

- The operations endpoint rejects declared request bodies larger than 1 KiB and authorization headers larger than 8 KiB before performing authentication or database work.
- The worker rejects declared request bodies larger than 1 KiB and worker-secret headers larger than 4 KiB.
- The worker refuses to start when its configured shared secret is shorter than 32 characters.
- Responses remain generic and non-cacheable; credentials and user-supplied header values are not reflected in error responses.
- Added source-contract regression checks for these request bounds and configuration requirements.
- Updated GitHub Actions path filters so the simulation suite also runs on pushes to `main`.

## Security boundaries retained

- The operations endpoint verifies the supplied access token with Supabase Auth and independently checks for an active `cr_admins` row server-side.
- The worker requires its dedicated shared-secret header and uses service-role credentials only from Edge Function environment variables.
- No service-role key or worker secret is included in browser code or committed configuration.
- The outbox remains inaccessible to `anon` and `authenticated` roles by the committed migration contract.
- Operations metrics remain aggregate-only and read-only.

## Residual review items

- The operations endpoint currently returns permissive `Access-Control-Allow-Origin: *`. Requests still require a valid bearer token and active administrator authorization, but before public deployment the allowed origin policy should be aligned with the final production site origins.
- The 1 KiB body check uses the declared `Content-Length`; these endpoints do not parse or consume request bodies. Infrastructure-level request limits should also be retained.
- Source tests cannot prove timing behavior, deployed secret strength, gateway limits, rate limiting, or actual Supabase authorization behavior.
- Rate limiting and alerting are not implemented in this phase. Consider gateway-level limits before enabling a scheduled or externally callable worker.
- The worker's shared-secret comparison is a best-effort application check, not a substitute for platform-level request controls or a dedicated scheduler identity.

## Validation

Run:

```sh
deno check supabase/functions/podcast-editorial-notification-worker/index.ts
deno check supabase/functions/podcast-editorial-notification-operations/index.ts
deno test --allow-read supabase/tests/phase-3.3-notification-contract.test.ts
deno test --allow-read supabase/tests/phase-3.8-free-readiness.test.ts
deno test supabase/tests/phase-3.9-worker-simulation.test.ts
```

No live Supabase project was accessed for this phase. No migration was applied, Edge Function deployed, secret configured, schedule created, or notification sent. Production activation remains a separate approval gate.
