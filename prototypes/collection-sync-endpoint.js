import { buildSyncResponse, validateSyncRequest } from "./collection-sync-api-contract.js";

const DEFAULT_MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_PREFLIGHT_HEADERS = new Set(["authorization", "apikey", "content-type"]);

const errorBody = (code, message) => ({
  protocolVersion: 1,
  status: "rejected",
  code,
  message,
});

function normalizeOrigins(origins) {
  if (!Array.isArray(origins)) throw new TypeError("An explicit CORS origin allowlist is required");
  const normalized = new Set();
  for (const origin of origins) {
    if (typeof origin !== "string" || origin === "*" || origin === "null") {
      throw new TypeError("CORS origins must be explicit origins; wildcards are not allowed");
    }
    let parsed;
    try { parsed = new URL(origin); } catch { throw new TypeError("Invalid CORS origin"); }
    if (parsed.origin !== origin || !["https:", "http:"].includes(parsed.protocol)) {
      throw new TypeError("CORS entries must be exact origins without paths");
    }
    normalized.add(origin);
  }
  return normalized;
}

function response(body, status, origin, allowedOrigins, extraHeaders = {}) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "vary": "Origin",
    ...extraHeaders,
  });
  if (origin && allowedOrigins.has(origin)) {
    headers.set("access-control-allow-origin", origin);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function textResponse(status, origin, allowedOrigins, extraHeaders = {}) {
  const headers = new Headers({
    "cache-control": "no-store",
    "vary": "Origin",
    ...extraHeaders,
  });
  if (origin && allowedOrigins.has(origin)) headers.set("access-control-allow-origin", origin);
  return new Response(null, { status, headers });
}

async function readBoundedJson(request, maxBodyBytes) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return { error: { status: 415, code: "unsupported_media_type", message: "Content-Type must be application/json" } };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { error: { status: 400, code: "invalid_request", message: "Invalid Content-Length" } };
    }
    if (Number(contentLength) > maxBodyBytes) {
      return { error: { status: 413, code: "body_too_large", message: "Request body exceeds the size limit" } };
    }
  }

  if (!request.body) {
    return { error: { status: 400, code: "invalid_request", message: "Request body must be valid JSON" } };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        try { await reader.cancel(); } catch { /* best-effort stream cancellation */ }
        return { error: { status: 413, code: "body_too_large", message: "Request body exceeds the size limit" } };
      }
      chunks.push(value);
    }
  } catch {
    return { error: { status: 400, code: "invalid_request", message: "Request body could not be read" } };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let source;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: { status: 400, code: "invalid_request", message: "Request body must be UTF-8 JSON" } };
  }
  try {
    return { body: JSON.parse(source) };
  } catch {
    return { error: { status: 400, code: "invalid_request", message: "Request body must be valid JSON" } };
  }
}

/**
 * Creates a fetch-compatible endpoint around trusted auth, rate-limit, and repository adapters.
 * verifyAccessToken MUST verify the token with Supabase Auth (e.g. auth.getUser(token)).
 * consumeRateLimit MUST use a shared, atomic limiter in a real multi-instance deployment.
 * applyOperation MUST use a user-scoped Supabase client so RLS remains enforced.
 * This prototype intentionally contains no network, Supabase SDK, or secrets.
 */
export function createCollectionSyncEndpoint({
  verifyAccessToken,
  consumeRateLimit,
  applyOperation,
  allowedOrigins,
  maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
}) {
  if (typeof verifyAccessToken !== "function" ||
      typeof consumeRateLimit !== "function" ||
      typeof applyOperation !== "function") {
    throw new TypeError("Trusted auth, rate-limit, and operation adapters are required");
  }
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 1024 * 1024) {
    throw new TypeError("maxBodyBytes must be an integer from 1 byte to 1 MiB");
  }
  const originAllowlist = normalizeOrigins(allowedOrigins);

  return async function handle(request) {
    const origin = request.headers.get("origin");
    if (origin && !originAllowlist.has(origin)) {
      return response(errorBody("origin_not_allowed", "Origin is not allowed"), 403, null, originAllowlist);
    }

    if (request.method === "OPTIONS") {
      if (!origin) return textResponse(400, null, originAllowlist);
      const requestedMethod = (request.headers.get("access-control-request-method") ?? "").toUpperCase();
      const requestedHeaders = (request.headers.get("access-control-request-headers") ?? "")
        .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
      if (requestedMethod !== "POST" || requestedHeaders.some(header => !ALLOWED_PREFLIGHT_HEADERS.has(header))) {
        return textResponse(403, origin, originAllowlist);
      }
      return textResponse(204, origin, originAllowlist, {
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "authorization, apikey, content-type",
        "access-control-max-age": "600",
      });
    }

    if (request.method !== "POST") {
      return response(errorBody("invalid_request", "POST is required"), 405, origin, originAllowlist, { allow: "POST, OPTIONS" });
    }

    const authorization = request.headers.get("authorization") ?? "";
    const match = /^Bearer ([^\s]{1,8192})$/.exec(authorization);
    if (!match) return response(errorBody("unauthenticated", "A valid bearer session is required"), 401, origin, originAllowlist);

    let principal;
    try {
      principal = await verifyAccessToken(match[1]);
    } catch {
      return response(errorBody("unauthenticated", "Session could not be verified"), 401, origin, originAllowlist);
    }
    if (!principal || typeof principal.id !== "string" || !principal.id) {
      return response(errorBody("unauthenticated", "Session could not be verified"), 401, origin, originAllowlist);
    }

    // Rate-limit before reading or parsing attacker-controlled JSON.
    let limit;
    try {
      limit = await consumeRateLimit({ principalId: principal.id });
    } catch {
      return response({ protocolVersion: 1, status: "retryable", code: "rate_limiter_unavailable", retryAfterMs: null }, 503, origin, originAllowlist);
    }
    if (!limit || limit.allowed !== true) {
      const retryAfterMs = Number.isSafeInteger(limit?.retryAfterMs) && limit.retryAfterMs >= 0 ? limit.retryAfterMs : 1000;
      return response({ protocolVersion: 1, status: "retryable", code: "rate_limited", retryAfterMs }, 429, origin, originAllowlist, {
        "retry-after": String(Math.max(1, Math.ceil(retryAfterMs / 1000))),
      });
    }

    const parsed = await readBoundedJson(request, maxBodyBytes);
    if (parsed.error) {
      return response(errorBody(parsed.error.code, parsed.error.message), parsed.error.status, origin, originAllowlist);
    }

    const body = parsed.body;
    const validation = validateSyncRequest(body);
    if (!validation.valid) {
      return response({ ...errorBody("invalid_request", "Request failed validation"), errors: validation.errors }, 400, origin, originAllowlist);
    }

    try {
      // Identity is injected from verified auth, never copied from request JSON.
      const result = await applyOperation({ principalId: principal.id, accessToken: match[1], request: body });
      if (!result || typeof result.status !== "string") {
        return response({ protocolVersion: 1, status: "retryable", code: "invalid_adapter_response", retryAfterMs: null }, 503, origin, originAllowlist);
      }
      if (result.status === "acknowledged") {
        return response(buildSyncResponse("acknowledged", {
          operationId: body.operationId,
          revision: result.revision,
          serverTime: result.serverTime ?? null,
        }), 200, origin, originAllowlist);
      }
      if (result.status === "conflict") {
        return response(buildSyncResponse("conflict", { current: result.current, reason: result.reason }), 409, origin, originAllowlist);
      }
      if (result.status === "forbidden" || result.status === "not_found" || result.status === "deleted") {
        return response(errorBody("forbidden", "Collection is unavailable"), 404, origin, originAllowlist);
      }
      if (result.status === "invalid") return response(errorBody("invalid_request", "Operation is not valid"), 400, origin, originAllowlist);
      if (result.status === "idempotency_mismatch") return response(errorBody("idempotency_mismatch", "Operation key was already used"), 409, origin, originAllowlist);
      if (result.status === "retryable") {
        return response(buildSyncResponse("retryable", { code: result.code, retryAfterMs: result.retryAfterMs }), 503, origin, originAllowlist);
      }
      return response({ protocolVersion: 1, status: "retryable", code: "unknown_adapter_status", retryAfterMs: null }, 503, origin, originAllowlist);
    } catch {
      return response({ protocolVersion: 1, status: "retryable", code: "temporarily_unavailable", retryAfterMs: null }, 503, origin, originAllowlist);
    }
  };
}
