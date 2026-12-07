# Phase 3.61 — Remote Sync Endpoint Security Hardening

## Scope

The isolated fetch-compatible endpoint prototype now enforces a bounded ingress and explicit transport policy. It remains a dependency-free prototype with injected Auth, rate-limit, and repository adapters. It is not a deployed Supabase Edge Function and makes no network calls.

## Implemented protections

- **CORS allowlist:** construction requires explicit exact origins; wildcard and path-bearing entries are rejected. Requests from unlisted browser origins fail before Auth or repository work.
- **Preflight:** OPTIONS is handled before bearer authentication. Only POST is advertised, and only Authorization, apikey, and Content-Type request headers are accepted.
- **Bounded body reading:** declared Content-Length is checked first, then the actual byte stream is counted and cancelled if it exceeds the configured cap. The default is 16 KiB and the configurable maximum is 1 MiB. JSON parsing occurs only after the byte limit is enforced.
- **Content type and UTF-8:** only application/json is accepted; malformed UTF-8 and invalid JSON receive safe client errors.
- **Authentication:** bearer token is passed to the injected trusted verifier. The principal ID comes only from its result; client-supplied identity fields remain rejected by the shared contract.
- **Rate limiting:** an injected limiter receives the verified principal ID before body parsing. Denials return 429 and Retry-After. Limiter outages fail closed with a generic 503.
- **Safe responses:** no-store and Vary: Origin are applied; internal adapter exceptions do not expose database, credential, or infrastructure details.

## Required production adapter behavior

1. Keep Supabase Edge Function platform JWT verification enabled for this user-session endpoint. Supabase's platform check is a first layer; the handler should still call Auth verification (for example, `auth.getUser(token)`) and create a fresh user-scoped client per request with the caller's Authorization header.
2. Put the publishable key in `apikey`, never in the Bearer Authorization header. Never expose a secret/service-role key in browser code.
3. Implement the limiter with a shared atomic store across function instances; an in-memory per-process counter is not a production rate limiter.
4. Configure the explicit production web-origin allowlist from reviewed deployment origins. Do not use wildcard CORS with credentials.
5. Keep RLS and database ownership checks as the final data authorization boundary.

## Tests

Phase 3.61 Deno tests cover:
- exact-origin CORS response and denied-origin short-circuit;
- valid OPTIONS preflight and rejection of disallowed methods/headers;
- actual streamed-byte cap and declared Content-Length cap;
- media type and malformed JSON rejection;
- authenticated-principal rate-limit keying, 429/Retry-After, and fail-closed limiter outage;
- successful no-store/CORS response headers;
- mandatory explicit origin allowlist and rate-limit adapter.

The existing Phase 3.54 endpoint tests and Phase 3.55 end-to-end repository tests were updated to inject explicit test-only origin and rate-limit adapters.

## Verification boundary and release status

The tests use fake Auth and rate-limit adapters. They do not verify a real Supabase JWT, exercise a real shared rate-limit service, or validate deployed gateway behavior. The production origin list, rate-limit backend, request caps, and function configuration still require review in a separately authorized staging environment.

**Release status remains NO-GO.** No Edge Function was deployed, no secrets or settings were configured, no Supabase schema/RLS/grants were changed, and no listener data or production activation was touched.
