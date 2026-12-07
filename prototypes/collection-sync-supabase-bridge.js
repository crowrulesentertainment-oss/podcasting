/**
 * Strict bridge between the persistent queue's adapter contract and the
 * user-scoped Supabase repository contract. No credentials are persisted.
 */
const ACTIONS = new Set(["item.add", "item.remove", "item.reorder", "collection.rename", "collection.delete"]);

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

      if (!result || typeof result !== "object") {
        return { status: "retryable", reason: "invalid_repository_response" };
      }
      if (result.status === "acknowledged") {
        if (!Number.isSafeInteger(result.revision) || result.revision < 0) {
          return { status: "retryable", reason: "invalid_acknowledgement" };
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
