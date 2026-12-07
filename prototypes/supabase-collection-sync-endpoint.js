import { createCollectionSyncEndpoint } from "./collection-sync-endpoint.js";
import { createSupabaseAuthVerifier } from "./supabase-auth-verifier.js";

/**
 * Compose the strict Supabase Auth claims verifier with the hardened endpoint.
 * The caller supplies the server-configured Supabase Auth client and the
 * already-approved shared limiter and user-scoped operation adapter.
 *
 * This composition does not create a Supabase client, read secrets, or connect
 * to a network. It is suitable for isolated integration tests and as a seam
 * for a separately reviewed server deployment adapter.
 */
export function createSupabaseCollectionSyncEndpoint({
  auth,
  expectedIssuer,
  consumeRateLimit,
  applyOperation,
  allowedOrigins,
  maxBodyBytes,
  now,
  clockSkewSeconds,
}) {
  const verifyAccessToken = createSupabaseAuthVerifier({
    auth,
    expectedIssuer,
    ...(now ? { now } : {}),
    ...(clockSkewSeconds !== undefined ? { clockSkewSeconds } : {}),
  });

  return createCollectionSyncEndpoint({
    verifyAccessToken,
    consumeRateLimit,
    applyOperation,
    allowedOrigins,
    ...(maxBodyBytes !== undefined ? { maxBodyBytes } : {}),
  });
}
