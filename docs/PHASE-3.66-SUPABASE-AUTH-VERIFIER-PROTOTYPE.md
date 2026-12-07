# Phase 3.66 — Supabase Auth Verifier Prototype

**Status:** isolated adapter and contract tests  
**Branch:** `main`  
**Staging/production:** untouched  
**Deployment decision:** NO-GO

## Implementation

`prototypes/supabase-auth-verifier.js` wraps a server-configured Supabase JS Auth client and calls:

```js
const { data, error } = await supabase.auth.getClaims(accessToken)
```

Supabase documents that `getClaims` verifies the JWT against the project's JWKS endpoint for asymmetric signing keys, and calls the Auth server to verify when symmetric signing keys are configured. The SDK owns signature verification and JWKS caching/refresh behavior. This adapter does not decode JWTs, implement cryptography, fetch JWKS itself, or pin signing keys.

After SDK verification, the adapter enforces:
- exact configured HTTPS issuer;
- authenticated audience (string or array);
- `role === "authenticated"`;
- `is_anonymous === false` (anonymous Auth identities are explicitly denied);
- UUID `sub`;
- integer, unexpired `exp`;
- integer `iat` within a bounded clock-skew allowance.

It returns only `{ id: verifiedSub }`. It ignores user metadata and never accepts an identity from request data.

## Server client configuration

The deployment adapter must construct its Supabase client on the server with the exact project URL and a publishable key, with session persistence and automatic refresh disabled for the stateless verifier. Do not use a service-role/secret key for token verification. Do not place any key in browser code or commit it to the repository.

The endpoint's `verifyAccessToken` dependency can be supplied by this adapter. The endpoint still requires the separate shared atomic limiter and user-scoped database operation adapter. This phase does not wire or deploy those services.

## Test coverage

`supabase/tests/phase-3.66-supabase-auth-verifier.test.ts` covers:
- verified subject returned through `getClaims`;
- malformed/oversized tokens and SDK errors;
- issuer, audience, role, UUID subject, and anonymous-user rejection;
- expired and future-issued tokens;
- simulated unknown-key/JWKS verification failure with fail-closed behavior;
- ignoring caller-controlled metadata and limiting returned principal fields;
- invalid configuration and clock-skew bounds.

These are adapter contract tests using a fake Auth client. They do **not** create signed JWTs, perform real cryptographic verification, contact a JWKS endpoint, or prove live signing-key rotation. The rotation guarantee comes from delegating verification to the supported SDK; it still requires real staging verification with current and standby keys.

## Staging acceptance still required

1. Pin and review the actual `@supabase/supabase-js` version and lockfile in the server deployment.
2. Construct the client with server-only project configuration and the intended publishable key.
3. Verify real signed tokens from two staging users.
4. Test wrong-project, expired, revoked/invalid, unknown-`kid`, and signing-key rotation cases.
5. Confirm anonymous Auth users are denied.
6. Confirm the endpoint consumes quota using the verified subject before body parsing and uses a user-scoped database client under RLS.
7. Test limiter outage, concurrent multi-instance quotas, and database isolation.
8. Review logs to ensure raw bearer tokens, claims payloads, and personal data are never logged.

No staging project, Auth user, key, secret, network integration, production object, or endpoint deployment was created. No production settings were changed.

**Decision: prototype complete; staging remains NO-GO pending approved live verification and the Phase 3.65 acceptance gates.**
