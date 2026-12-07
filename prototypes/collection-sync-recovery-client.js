import { rebaseCollectionOperation } from "./collection-sync-recovery.js";

// Joins the pure recovery decision to the in-memory sync queue.
// It never sends a request: the caller decides when to flush the replacement.
export function recoverQueuedCollectionConflict(client, operationId, currentSnapshot, newOperationId) {
  if (!client || typeof client.inspect !== "function" ||
      typeof client.replaceConflicted !== "function" ||
      typeof client.discardConflicted !== "function") {
    throw new TypeError("A compatible collection sync client is required");
  }
  const state = client.inspect();
  const queued = state.queue.find(item => item.id === operationId);
  if (!queued || queued.state !== "conflicted") {
    throw new Error("The requested operation is not queued as conflicted");
  }
  if (queued.ownerId !== state.ownerId ||
      currentSnapshot?.ownerId !== state.ownerId ||
      queued.collectionId !== currentSnapshot?.collectionId) {
    throw new Error("Conflict recovery must remain within the same account and collection");
  }

  const decision = rebaseCollectionOperation({
    operationId: queued.id,
    ownerId: queued.ownerId,
    collectionId: queued.collectionId,
    expectedRevision: queued.baseRevision,
    action: queued.type,
    payload: queued.payload,
  }, currentSnapshot, newOperationId);

  if (decision.status === "rebased") {
    const replacement = {
      id: decision.operation.operationId,
      ownerId: decision.operation.ownerId,
      collectionId: decision.operation.collectionId,
      type: decision.operation.action,
      baseRevision: decision.operation.expectedRevision,
      payload: decision.operation.payload,
    };
    const queuedResult = client.replaceConflicted(operationId, replacement);
    return { ...decision, queue: queuedResult };
  }
  if (decision.status === "already_applied") {
    const resolved = client.discardConflicted(operationId, "already_applied");
    return { ...decision, queue: resolved };
  }
  // Review-required and deleted states remain queued and untouched.
  return decision;
}
