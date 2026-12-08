/**
 * Strict bridge between the persistent queue and the user-scoped collection API.
 * Supports the Phase 3.118 safe envelope and the legacy repository prototype.
 * Credentials are acquired per request and are never persisted.
 */
const ACTIONS = new Set(["item.add", "item.remove", "item.reorder", "collection.rename", "collection.delete"]);
const PERMANENT_CODES = new Set([
  "UNAUTHENTICATED", "FORBIDDEN", "INVALID_ARGUMENT", "RESOURCE_NOT_FOUND",
  "ALREADY_EXISTS", "INVALID_REFERENCE",
]);
const RETRYABLE_CODES = new Set([
  "RETRYABLE_CONFLICT", "RETRYABLE_DATABASE", "RETRYABLE_BUSY",
  "RETRYABLE_CANCELLED", "INTERNAL_ERROR",
]);

function toRepositoryRequest(operation) {
  if (!operation || typeof operation !== "object" || Array.isArray(operation) ||
      typeof operation.id !== "string" || !operation.id.trim() ||
      typeof operation.collectionId !== "string" || !operation.collectionId.trim() ||
      !ACTIONS.has(operation.type) ||
      !Number.isSafeInteger(operation.baseRevision) || operation.baseRevision < 1 ||
      !operation.payload || typeof operation.payload !== "object" || Array.isArray(operation.payload)) {
    throw new TypeError("Queued operation does not match the collection sync protocol");
  }
  return {
    protocolVersion: 1,
    operationId: operation.id,
    collectionId: operation.collectionId,
    expectedRevision: operation.baseRevision,
    action: operation.type,
    payload: structuredClone(operation.payload),
  };
}

function normalizeSnapshot(operation, revision, shows) {
  if (!Number.isSafeInteger(revision) || revision < 1 || !Array.isArray(shows)) return null;
  const showIds = [];
  for (const item of shows) {
    if (!item || typeof item !== "object" || typeof item.showId !== "string" ||
        !Number.isSafeInteger(item.position) || item.position < 0) return null;
    showIds.push(item.showId);
  }
  if (new Set(showIds).size !== showIds.length) return null;
  return { collectionId: operation.collectionId, revision, showIds };
}

function normalizeApiEnvelope(result, operation) {
  if (result.ok === true && result.outcome === "acknowledged") {
    if (result.operationId !== operation.id ||
        !Number.isSafeInteger(result.revision) || result.revision < 1) {
      return { status: "retryable", reason: "invalid_acknowledgement" };
    }
    return { status: "acknowledged", operationId: result.operationId, revision: result.revision, serverTime: null };
  }
  if (result.ok === true && result.outcome === "conflict") {
    const snapshot = normalizeSnapshot(operation, result.revision, result.shows);
    return snapshot
      ? { status: "conflict", snapshot }
      : { status: "retryable", reason: "invalid_conflict_snapshot" };
  }
  if (result.ok === false && result.error && typeof result.error.code === "string") {
    const code = result.error.code;
    if (PERMANENT_CODES.has(code) && result.error.retryable === false) {
      return { status: "permanent", code: code.toLowerCase() };
    }
    if (RETRYABLE_CODES.has(code) && result.error.retryable === true) {
      return { status: "retryable", reason: code.toLowerCase() };
    }
    return { status: "retryable", reason: "unrecognized_api_error" };
  }
  return null;
}

export function createQueueSupabaseAdapter({ repository, getAccessToken }) {
  if (!repository || typeof repository.applyOperation !== "function" ||
      typeof getAccessToken !== "function") {
    throw new TypeError("A Supabase repository and authenticated token provider are required");
  }

  return Object.freeze({
    async applyOperation(operation, authenticatedUserId) {
      if (typeof authenticatedUserId !== "string" || !authenticatedUserId ||
          operation?.ownerId !== authenticatedUserId) {
        return { status: "permanent", code: "account_mismatch" };
      }

      let request;
      try {
        request = toRepositoryRequest(operation);
      } catch {
        return { status: "permanent", code: "invalid_operation" };
      }

      let accessToken;
      try {
        accessToken = await getAccessToken({ ownerId: authenticatedUserId });
      } catch {
        return { status: "retryable", reason: "session_unavailable" };
      }
      if (typeof accessToken !== "string" || !accessToken.trim()) {
        return { status: "retryable", reason: "session_unavailable" };
      }

      let result;
      try {
        result = await repository.applyOperation({
          principalId: authenticatedUserId,
          accessToken,
          request,
        });
      } catch {
        return { status: "retryable", reason: "repository_unavailable" };
      }

      if (!result || typeof result !== "object" || Array.isArray(result)) {
        return { status: "retryable", reason: "invalid_repository_response" };
      }

      // Phase 3.118 envelope: never infer the acknowledgement ID from our own request.
      if (Object.hasOwn(result, "ok")) {
        return normalizeApiEnvelope(result, operation) ??
          { status: "retryable", reason: "unexpected_repository_response" };
      }

      // Backward-compatible prototype contract while the endpoint is still a design candidate.
      if (result.status === "acknowledged") {
        if (!Number.isSafeInteger(result.revision) || result.revision < 1) {
          return { status: "retryable", reason: "invalid_acknowledgement" };
        }
        if (result.operationId !== undefined && result.operationId !== operation.id) {
          return { status: "retryable", reason: "acknowledgement_id_mismatch" };
        }
        return {
          status: "acknowledged",
          operationId: operation.id,
          revision: result.revision,
          serverTime: result.serverTime ?? null,
        };
      }
      if (result.status === "conflict") {
        const snapshot = result.current ?? result.snapshot;
        if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
          return { status: "retryable", reason: "invalid_conflict_snapshot" };
        }
        return { status: "conflict", snapshot: structuredClone(snapshot) };
      }
      if (["not_found", "deleted", "idempotency_mismatch", "invalid"].includes(result.status)) {
        return { status: "permanent", code: result.status };
      }
      if (result.status === "retryable") {
        return { status: "retryable", reason: typeof result.code === "string" ? result.code : "temporary_failure" };
      }
      return { status: "retryable", reason: "unexpected_repository_response" };
    },
  });
}
