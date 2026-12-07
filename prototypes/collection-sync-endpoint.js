import { buildSyncResponse, validateSyncRequest } from "./collection-sync-api-contract.js";

const json = (body, status) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

const errorBody = (code, message) => ({
  protocolVersion: 1,
  status: "rejected",
  code,
  message,
});

/**
 * Creates a fetch-compatible endpoint around trusted auth and repository adapters.
 * verifyAccessToken MUST verify the token with Supabase Auth (e.g. auth.getUser(token)).
 * applyOperation MUST use a user-scoped Supabase client so RLS remains enforced.
 * This prototype intentionally contains no network, Supabase SDK, or secrets.
 */
export function createCollectionSyncEndpoint({ verifyAccessToken, applyOperation }) {
  if (typeof verifyAccessToken !== "function" || typeof applyOperation !== "function") {
    throw new TypeError("Trusted auth and operation adapters are required");
  }

  return async function handle(request) {
    if (request.method !== "POST") {
      return json(errorBody("invalid_request", "POST is required"), 405);
    }

    const authorization = request.headers.get("authorization") ?? "";
    const match = /^Bearer ([^\s]+)$/.exec(authorization);
    if (!match) return json(errorBody("unauthenticated", "A valid bearer session is required"), 401);

    let principal;
    try {
      principal = await verifyAccessToken(match[1]);
    } catch {
      return json(errorBody("unauthenticated", "Session could not be verified"), 401);
    }
    if (!principal || typeof principal.id !== "string" || !principal.id) {
      return json(errorBody("unauthenticated", "Session could not be verified"), 401);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json(errorBody("invalid_request", "Request body must be valid JSON"), 400);
    }
    const validation = validateSyncRequest(body);
    if (!validation.valid) {
      return json({ ...errorBody("invalid_request", "Request failed validation"), errors: validation.errors }, 400);
    }

    try {
      // Identity is injected from verified auth, never copied from request JSON.
      const result = await applyOperation({ principalId: principal.id, request: body });
      if (!result || typeof result.status !== "string") {
        return json({ protocolVersion: 1, status: "retryable", code: "invalid_adapter_response", retryAfterMs: null }, 503);
      }
      if (result.status === "acknowledged") {
        return json(buildSyncResponse("acknowledged", {
          operationId: body.operationId,
          revision: result.revision,
          serverTime: result.serverTime ?? null,
        }), 200);
      }
      if (result.status === "conflict") {
        return json(buildSyncResponse("conflict", { current: result.current, reason: result.reason }), 409);
      }
      if (result.status === "forbidden" || result.status === "not_found" || result.status === "deleted") {
        // Do not reveal whether another account owns the supplied collection ID.
        return json(errorBody("forbidden", "Collection is unavailable"), 404);
      }
      if (result.status === "invalid") return json(errorBody("invalid_request", "Operation is not valid"), 400);
      if (result.status === "idempotency_mismatch") return json(errorBody("idempotency_mismatch", "Operation key was already used"), 409);
      if (result.status === "retryable") {
        return json(buildSyncResponse("retryable", { code: result.code, retryAfterMs: result.retryAfterMs }), 503);
      }
      return json({ protocolVersion: 1, status: "retryable", code: "unknown_adapter_status", retryAfterMs: null }, 503);
    } catch {
      // Avoid exposing database errors, SQL text, or ownership details.
      return json({ protocolVersion: 1, status: "retryable", code: "temporarily_unavailable", retryAfterMs: null }, 503);
    }
  };
}
