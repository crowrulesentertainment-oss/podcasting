// Transport-neutral remote sync API contract. Validation only; no auth or database access.
export const SYNC_PROTOCOL_VERSION = 1;
export const SYNC_ACTIONS = Object.freeze([
  "collection.create",
  "collection.update",
  "collection.delete",
  "item.add",
  "item.remove",
  "item.reorder",
]);

const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

export function validateSyncRequest(request) {
  const errors = [];
  if (!isRecord(request)) return { valid: false, errors: ["Request must be a JSON object"] };
  if (request.protocolVersion !== SYNC_PROTOCOL_VERSION) errors.push("Unsupported protocolVersion");
  if (typeof request.operationId !== "string" || request.operationId.length < 8 || request.operationId.length > 128) errors.push("operationId must be a string between 8 and 128 characters");
  if (typeof request.collectionId !== "string" || request.collectionId.length < 1 || request.collectionId.length > 128) errors.push("collectionId must be a string between 1 and 128 characters");
  if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 0) errors.push("expectedRevision must be a non-negative safe integer");
  if (!SYNC_ACTIONS.includes(request.action)) errors.push("Unsupported action");
  if (!isRecord(request.payload)) errors.push("payload must be a JSON object");
  if ("ownerId" in request || "userId" in request || "user_id" in request) errors.push("Identity fields must not be supplied by the client");
  if (request.payload && isRecord(request.payload) && ("ownerId" in request.payload || "userId" in request.payload || "user_id" in request.payload)) errors.push("Payload must not contain identity fields");
  if (request.payload && isRecord(request.payload) && JSON.stringify(request.payload).length > 65536) errors.push("payload exceeds 64 KiB");
  return { valid: errors.length === 0, errors };
}

/** @returns {any} */
export function buildSyncResponse(status, fields = {}) {
  const common = { protocolVersion: SYNC_PROTOCOL_VERSION, status };
  if (status === "acknowledged") {
    if (typeof fields.operationId !== "string" || !Number.isSafeInteger(fields.revision) || fields.revision < 0) throw new Error("Acknowledgement requires operationId and non-negative revision");
    return { ...common, operationId: fields.operationId, revision: fields.revision, serverTime: fields.serverTime ?? null };
  }
  if (status === "conflict") {
    if (!isRecord(fields.current)) throw new Error("Conflict requires the current server snapshot");
    return { ...common, current: structuredClone(fields.current), reason: fields.reason ?? "revision_mismatch" };
  }
  if (status === "rejected") {
    if (!["invalid_request", "unauthenticated", "forbidden", "deleted", "idempotency_mismatch"].includes(fields.code)) throw new Error("Rejected response requires a recognized code");
    return { ...common, code: fields.code, message: String(fields.message ?? "Request rejected") };
  }
  if (status === "retryable") {
    return { ...common, code: String(fields.code ?? "temporarily_unavailable"), retryAfterMs: Number.isSafeInteger(fields.retryAfterMs) && fields.retryAfterMs >= 0 ? fields.retryAfterMs : null };
  }
  throw new Error("Unsupported response status");
}
