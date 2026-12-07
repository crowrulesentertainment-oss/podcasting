import { assertEquals } from "jsr:@std/assert";

const endpoint = await Deno.readTextFile("prototypes/collection-sync-endpoint.js");
const limiter = await Deno.readTextFile("supabase/tests/phase-3.64-disposable-rate-limit.sql");
const blueprint = await Deno.readTextFile("docs/PHASE-3.65-STAGING-AUTH-RATE-LIMIT-SECURITY-BLUEPRINT.md");

function has(source: string, value: string) {
  if (!source.includes(value)) throw new Error(`Expected Phase 3.65 contract to include: ${value}`);
}

Deno.test("Phase 3.65 requires verified Supabase Auth claims, not decoded or caller identity", () => {
  for (const term of ["auth.getClaims(accessToken)", "auth.getUser(accessToken)", "getSession()", "user_metadata", "published JWKS", "signing-key rotation"]) has(blueprint, term);
  has(endpoint, "verifyAccessToken");
  has(endpoint, "principal.id");
  has(endpoint, "Identity is injected from verified auth");
  assertEquals(endpoint.includes("decodeJwt"), false);
});

Deno.test("Phase 3.65 preserves endpoint security ordering and fail-closed behavior", () => {
  for (const term of ["CORS allowlist", "Verify token", "Consume the shared database quota", "streamed request byte limit", "fail closed", "upstream IP/perimeter controls"]) has(blueprint, term);
  has(endpoint, "Rate-limit before reading or parsing attacker-controlled JSON");
  has(endpoint, "rate_limiter_unavailable");
  has(endpoint, "DEFAULT_MAX_BODY_BYTES");
});

Deno.test("Phase 3.65 explicitly gates the disposable SECURITY DEFINER fixture", () => {
  has(limiter, "security definer");
  for (const term of ["NOLOGIN", "SECURITY INVOKER", "function-owner role", "Revoke function execution", "Supabase Advisors", "schema exposure"]) has(blueprint, term);
});

Deno.test("Phase 3.65 requires two-user staging, key rotation, isolation, and rollback evidence", () => {
  for (const term of ["Two real Supabase Auth users", "Anonymous", "Rotation", "Concurrent multi-instance", "cross-user", "backup/restore", "rollback", "NO-GO"]) has(blueprint, term);
});

Deno.test("Phase 3.65 does not authorize staging or production resources", () => {
  for (const term of ["No real Supabase Auth verifier", "No staging project", "No production resources or settings were changed", "explicit staging approval"]) has(blueprint, term);
  assertEquals(blueprint.includes("Production deployment approved"), false);
});
