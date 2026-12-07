// Deterministic recovery decisions for operations rejected by a newer collection revision.
// This module is pure: it never sends requests, persists state, or invents operation IDs.
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

export function rebaseCollectionOperation(operation, current, newOperationId) {
  if (!isRecord(operation) || !isRecord(current)) throw new TypeError("An operation and current server snapshot are required");
  if (!operation.operationId || !operation.collectionId || !operation.ownerId ||
      operation.collectionId !== current.collectionId || operation.ownerId !== current.ownerId) {
    throw new Error("Operation and snapshot must belong to the same account and collection");
  }
  if (!Number.isSafeInteger(current.revision) || current.revision < 1 ||
      !Array.isArray(current.showIds) || current.showIds.some(id => typeof id !== "string") ||
      new Set(current.showIds).size !== current.showIds.length) {
    throw new TypeError("Current server snapshot is invalid");
  }
  if (current.deleted === true || current.deletedAt != null) return { status: "deleted", revision: current.revision };
  if (!newOperationId || typeof newOperationId !== "string" || newOperationId === operation.operationId) {
    throw new Error("Recovery requires a fresh operation ID");
  }

  const payload = operation.payload;
  if (!isRecord(payload)) throw new TypeError("Operation payload is invalid");

  if (operation.action === "item.add") {
    if (typeof payload.showId !== "string" || !payload.showId) throw new TypeError("Show ID is required");
    if (current.showIds.includes(payload.showId)) return { status: "already_applied", revision: current.revision };
    return {
      status: "rebased",
      operation: {
        ...structuredClone(operation),
        operationId: newOperationId,
        expectedRevision: current.revision,
        payload: { showId: payload.showId, position: current.showIds.length },
      },
    };
  }

  if (operation.action === "item.remove") {
    if (typeof payload.showId !== "string" || !payload.showId) throw new TypeError("Show ID is required");
    if (!current.showIds.includes(payload.showId)) return { status: "already_applied", revision: current.revision };
    return {
      status: "rebased",
      operation: {
        ...structuredClone(operation),
        operationId: newOperationId,
        expectedRevision: current.revision,
        payload: { showId: payload.showId },
      },
    };
  }

  if (operation.action === "item.reorder" || operation.action === "collection.rename" ||
      operation.action === "collection.delete") {
    return {
      status: "review_required",
      reason: "non_commutative_change",
      current: structuredClone(current),
      originalOperation: structuredClone(operation),
    };
  }

  throw new Error("This operation cannot be automatically rebased");
}
