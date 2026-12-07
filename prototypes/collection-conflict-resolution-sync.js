import { previewVisualConflictResolution } from "./collection-conflict-resolution.js";

// Produces a reviewable sequence using only the Phase 3.98 supported membership actions.
// The caller must obtain fresh operation IDs and explicitly confirm before queue mutation.
export function prepareVisualResolutionPlan(review, choice) {
  const preview = previewVisualConflictResolution(review, choice);
  const serverIds = [...review.server.showIds];
  const targetIds = [...preview.collection.showIds];
  const steps = [];
  let working = [...serverIds];
  let revision = review.server.revision;

  for (const showId of [...working]) {
    if (!targetIds.includes(showId)) {
      steps.push({ action: "item.remove", baseRevision: revision++, payload: { showId } });
      working = working.filter(id => id !== showId);
    }
  }
  for (const showId of targetIds) {
    if (!working.includes(showId)) {
      const position = targetIds.indexOf(showId);
      steps.push({ action: "item.add", baseRevision: revision++, payload: { showId, position } });
      working.splice(position, 0, showId);
    }
  }
  if (working.some((id, index) => id !== targetIds[index])) {
    steps.push({ action: "item.reorder", baseRevision: revision++, payload: { showIds: targetIds } });
  }

  return Object.freeze({
    status: "confirmation-required",
    ownerId: review.ownerId,
    collectionId: review.collectionId,
    choice,
    baseRevision: review.server.revision,
    serverShowIds: serverIds,
    targetShowIds: targetIds,
    preview,
    steps,
    operationCount: steps.length,
  });
}

export function confirmVisualResolutionPlan({
  client,
  conflictedOperationId,
  plan,
  currentServerSnapshot,
  operationIds,
}) {
  if (!client || typeof client.inspect !== "function" ||
      typeof client.replaceConflictedBatch !== "function" ||
      typeof client.discardConflicted !== "function") {
    throw new TypeError("A compatible collection sync client is required");
  }
  if (plan?.status !== "confirmation-required") throw new Error("A prepared resolution plan is required");
  const state = client.inspect();
  const conflicted = state.queue.find(item => item.id === conflictedOperationId);
  if (!conflicted || conflicted.state !== "conflicted") throw new Error("The original operation is not awaiting conflict review");
  if (state.ownerId !== plan.ownerId || conflicted.ownerId !== plan.ownerId ||
      conflicted.collectionId !== plan.collectionId ||
      currentServerSnapshot?.ownerId !== plan.ownerId ||
      currentServerSnapshot?.collectionId !== plan.collectionId) {
    throw new Error("Resolution must remain within the same account and collection");
  }
  if (currentServerSnapshot.revision !== plan.baseRevision ||
      !Array.isArray(currentServerSnapshot.showIds) ||
      currentServerSnapshot.showIds.length !== plan.serverShowIds.length ||
      currentServerSnapshot.showIds.some((id, index) => id !== plan.serverShowIds[index])) {
    throw new Error("Server collection changed after preview; refresh the review before confirming");
  }
  if (!["item.add", "item.remove", "item.reorder"].includes(conflicted.type)) {
    throw new Error("Only membership and ordering conflicts can use this resolution workflow");
  }

  if (plan.steps.length === 0) {
    const result = client.discardConflicted(
      conflictedOperationId,
      plan.choice === "keep-server" ? "user_kept_server" : "resolution_already_matches_server",
    );
    return { status: "confirmed-no-change", queue: result, operationIds: [] };
  }
  if (!Array.isArray(operationIds) || operationIds.length !== plan.steps.length ||
      operationIds.some(id => typeof id !== "string" || !id.trim()) ||
      new Set(operationIds).size !== operationIds.length ||
      operationIds.includes(conflictedOperationId)) {
    throw new Error("Provide one fresh unique operation ID for every resolution step");
  }

  const replacements = plan.steps.map((step, index) => ({
    id: operationIds[index],
    ownerId: plan.ownerId,
    collectionId: plan.collectionId,
    type: step.action,
    baseRevision: step.baseRevision,
    payload: step.payload,
  }));
  const queued = client.replaceConflictedBatch(conflictedOperationId, replacements);
  return { status: "confirmed-and-queued", queue: queued, operationIds: [...operationIds] };
}
