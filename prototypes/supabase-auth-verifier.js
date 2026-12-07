const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Wraps Supabase JS auth.getClaims(accessToken) as the endpoint's trusted verifier.
 *
 * The Supabase SDK performs JWT signature verification using the project's
 * published JWKS for asymmetric signing keys, and uses its Auth-server
 * verification path for symmetric signing keys. This adapter adds strict
 * project/claims policy after cryptographic verification.
 *
 * This module deliberately does not decode JWTs, fetch JWKS itself, cache keys,
 * or contain project credentials. Supply a server-configured Supabase client.
 */
export function createSupabaseAuthVerifier({
  auth,
  expectedIssuer,
  now = () => Math.floor(Date.now() / 1000),
  clockSkewSeconds = 30,
}) {
  if (!auth || typeof auth.getClaims !== "function") {
    throw new TypeError("A Supabase Auth client with getClaims(accessToken) is required");
  }
  if (typeof expectedIssuer !== "string" || !/^https:\/\//.test(expectedIssuer)) {
    throw new TypeError("An exact HTTPS Supabase Auth issuer is required");
  }
  if (typeof now !== "function") throw new TypeError("now must be a function");
  if (!Number.isSafeInteger(clockSkewSeconds) || clockSkewSeconds < 0 || clockSkewSeconds > 120) {
    throw new TypeError("clockSkewSeconds must be an integer from 0 to 120");
  }

  return async function verifyAccessToken(accessToken) {
    if (typeof accessToken !== "string" || accessToken.length < 20 || accessToken.length > 8192) {
      throw new Error("Invalid access token");
    }

    // getClaims verifies the signature; never replace it with local JWT decoding.
    const result = await auth.getClaims(accessToken);
    if (result?.error) throw new Error("Supabase Auth rejected the access token");
    const claims = result?.data?.claims;
    if (!claims || typeof claims !== "object") throw new Error("Verified claims are missing");

    const currentTime = now();
    if (!Number.isSafeInteger(currentTime) || currentTime < 0) throw new Error("Invalid verifier clock");

    const audience = claims.aud;
    const audienceValid = audience === "authenticated" ||
      (Array.isArray(audience) && audience.includes("authenticated"));

    if (claims.iss !== expectedIssuer ||
        !audienceValid ||
        claims.role !== "authenticated" ||
        claims.is_anonymous !== false ||
        typeof claims.sub !== "string" ||
        !UUID_PATTERN.test(claims.sub) ||
        !Number.isSafeInteger(claims.exp) ||
        claims.exp <= currentTime ||
        !Number.isSafeInteger(claims.iat) ||
        claims.iat > currentTime + clockSkewSeconds) {
      throw new Error("Access token claims do not satisfy collection-sync policy");
    }

    // Only the verified subject crosses the trust boundary.
    return Object.freeze({ id: claims.sub });
  };
}
