# Phase 3.11 — Deployment Configuration & Environment Protection

## Changes

- Replaced wildcard CORS on the notification operations endpoint with an explicit exact-origin allowlist.
- The endpoint reads `PODCAST_OPERATIONS_ALLOWED_ORIGINS` as a comma-separated list of complete origins (scheme, hostname, optional port; no paths or wildcard entries).
- HTTPS origins are required, with HTTP permitted only for explicitly configured `localhost` or `127.0.0.1` development origins.
- Missing or invalid allowlist configuration fails closed with a generic 503 response.
- Requests carrying an unapproved Origin are rejected with 403. Preflight requests require an approved Origin.
- Responses vary on Origin and only echo an exact allowlisted origin.
- Added regression checks for exact-origin matching, fail-closed configuration, and absence of wildcard CORS.

## Required Edge Function configuration

Set these only in the Supabase Edge Function environment / secret store; never in browser JavaScript, repository files, or public build variables.

| Variable | Requirement |
|---|---|
| `SUPABASE_URL` | Correct URL for the isolated target environment |
| `SUPABASE_SERVICE_ROLE_KEY` | Target environment's service-role secret; server-side only |
| `PODCAST_OPERATIONS_ALLOWED_ORIGINS` | Comma-separated exact HTTPS origins of the approved operations UI |
| `PODCAST_EDITORIAL_WORKER_SECRET` | Random secret of at least 32 characters; worker only |

Do not copy production credentials into staging or development. Use separate project credentials and unique worker secrets per environment. No values are committed here.

Example origin format (illustrative only; do not configure until the actual hosting domain is confirmed):
`https://podcasting.example.com,https://admin.example.com`

## Environment protection checklist

- [ ] Confirm the Supabase project ref and environment before setting any secret.
- [ ] Confirm the site origin(s) from the deployed hosting configuration; do not guess production domains.
- [ ] Configure the allowlist on the operations Edge Function only.
- [ ] Configure the worker secret independently on the worker Edge Function.
- [ ] Confirm the worker secret is randomly generated and at least 32 characters.
- [ ] Confirm staging and production secrets are unique and stored only in their own environments.
- [ ] Confirm service-role keys never appear in frontend assets, GitHub commits, logs, or CI output.
- [ ] Configure gateway/scheduler-level rate limits before enabling an externally callable or scheduled worker.
- [ ] Validate approved-origin preflight, rejected-origin behavior, admin authorization, and no-origin server-to-server behavior in isolated staging.
- [ ] Verify the deployed functions are not enabled against production until explicit approval.

## Rate-limit readiness

Application-level request-size and header bounds are in place. This phase does not implement a rate limiter. Before activation, enforce request-rate limits at the API gateway or scheduler boundary, restrict who can invoke the worker, and monitor repeated authentication failures. Do not expose the worker endpoint to general browser traffic.

## Current deployment status

This is source and configuration readiness only. No Supabase secrets were set, no functions were deployed, no staging project was provisioned, no migration was applied, and no notifications were sent. The existing isolated staging environment remains unavailable; the previously inspected development branch is failed and no paid replacement is being created. Production activation still requires separate explicit approval.
