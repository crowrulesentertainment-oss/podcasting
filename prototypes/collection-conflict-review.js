// Pure conflict-review decisions. No storage, network, or account session access.
export function clone(value) {
  return structuredClone(value);
}

export function beginReview(conflict) {
  if (!conflict || !conflict.deviceA || !conflict.deviceB) throw new Error("Both device versions are required");
  if (conflict.deviceA.ownerId !== conflict.deviceB.ownerId) throw new Error("Cannot review versions from different accounts");
  return {
    status: "reviewing",
    ownerId: conflict.deviceA.ownerId,
    conflict: clone(conflict),
  };
}

export function resolveReview(review, choice) {
  if (review?.status !== "reviewing") throw new Error("Review is not active");
  const { type, deviceA, deviceB } = review.conflict;
  let selected;
  if (choice === "device-a") selected = deviceA;
  else if (choice === "device-b") selected = deviceB;
  else if (choice === "keep-both" && type === "membership") {
    selected = { ...deviceA, showIds: [...new Set([...deviceA.showIds, ...deviceB.showIds])] };
  } else {
    throw new Error("That resolution is not available for this conflict");
  }
  return { status: "resolved", choice, collection: clone(selected), alternativesPreserved: true };
}

export function cancelReview(review) {
  if (review?.status !== "reviewing") throw new Error("Review is not active");
  return {
    status: "cancelled",
    deviceA: clone(review.conflict.deviceA),
    deviceB: clone(review.conflict.deviceB),
  };
}

export function restoreAsNewCollection(snapshot, newId) {
  if (!snapshot || !newId || newId === snapshot.id) throw new Error("Restore requires a new collection ID");
  return {
    ...clone(snapshot),
    id: newId,
    revision: 0,
    deletedAt: null,
    restoredFrom: snapshot.id,
  };
}
