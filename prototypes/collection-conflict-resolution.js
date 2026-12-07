// Listener Studio visual conflict-resolution decisions. Preview-only; no persistence or network.
const copy = value => structuredClone(value);

function normalize(snapshot, label) {
  if (!snapshot || typeof snapshot !== "object") throw new Error(`${label} snapshot is required`);
  const ownerId = snapshot.ownerId;
  const collectionId = snapshot.collectionId ?? snapshot.id;
  if (!ownerId || !collectionId || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) {
    throw new Error(`${label} snapshot identity and revision are invalid`);
  }
  if (snapshot.deletedAt != null || snapshot.deleted === true) {
    throw new Error(`${label} collection is deleted; restore it as a new collection instead`);
  }
  if (!Array.isArray(snapshot.showIds) ||
      snapshot.showIds.some(id => typeof id !== "string" || !id.trim()) ||
      new Set(snapshot.showIds).size !== snapshot.showIds.length) {
    throw new Error(`${label} membership list must contain unique show IDs`);
  }
  return { ...copy(snapshot), collectionId, showIds: [...snapshot.showIds] };
}

export function beginVisualConflictReview({ server, local }) {
  const currentServer = normalize(server, "Server");
  const currentLocal = normalize(local, "Local");
  if (currentServer.ownerId !== currentLocal.ownerId ||
      currentServer.collectionId !== currentLocal.collectionId) {
    throw new Error("Conflict snapshots must belong to the same account and collection");
  }
  return Object.freeze({
    status: "reviewing",
    ownerId: currentServer.ownerId,
    collectionId: currentServer.collectionId,
    server: currentServer,
    local: currentLocal,
  });
}

export function previewVisualConflictResolution(review, choice) {
  if (review?.status !== "reviewing") throw new Error("Conflict review is not active");
  const serverIds = review.server.showIds;
  const localIds = review.local.showIds;
  let showIds;
  if (choice === "keep-server") showIds = [...serverIds];
  else if (choice === "keep-local") showIds = [...localIds];
  else if (choice === "merge-memberships") {
    // Keep server ordering stable; append local-only memberships in their local order.
    showIds = [...serverIds, ...localIds.filter(id => !serverIds.includes(id))];
  } else {
    throw new Error("Choose server, local, or merge memberships");
  }
  return {
    status: "preview",
    choice,
    ownerId: review.ownerId,
    collectionId: review.collectionId,
    baseRevision: review.server.revision,
    collection: { ...copy(review.server), showIds },
    changes: {
      added: showIds.filter(id => !serverIds.includes(id)),
      removed: serverIds.filter(id => !showIds.includes(id)),
      reordered: choice === "keep-local" && showIds.length === serverIds.length &&
        showIds.some((id, index) => id !== serverIds[index]),
    },
    confirmationRequired: true,
    originalsPreserved: true,
  };
}

export function cancelVisualConflictReview(review) {
  if (review?.status !== "reviewing") throw new Error("Conflict review is not active");
  return { status: "cancelled", server: copy(review.server), local: copy(review.local) };
}
