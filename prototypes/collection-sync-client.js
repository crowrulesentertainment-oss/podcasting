// In-memory client sync coordinator contract. No browser storage, timers, or network.
export const RETRY_POLICY = Object.freeze({ baseDelayMs: 1000, maxDelayMs: 30000, maxAttempts: 5 });

/**
 * @param {{ownerId: string, adapter: {applyOperation: (operation: any, authenticatedUserId: string) => Promise<any>}, retryPolicy?: {baseDelayMs: number, maxDelayMs: number, maxAttempts: number}, now?: () => number, random?: () => number, canSend?: () => boolean}} options
 */
export function createSyncClient(options) {
  const { ownerId, adapter, retryPolicy = RETRY_POLICY, now = () => Date.now(), random = Math.random, canSend = () => true } = options;
  if (!ownerId || !adapter || typeof adapter.applyOperation !== "function") {
    throw new Error("An authenticated owner and sync adapter are required");
  }
  if (!Number.isSafeInteger(retryPolicy.baseDelayMs) || retryPolicy.baseDelayMs < 1 ||
      !Number.isSafeInteger(retryPolicy.maxDelayMs) || retryPolicy.maxDelayMs < retryPolicy.baseDelayMs ||
      !Number.isSafeInteger(retryPolicy.maxAttempts) || retryPolicy.maxAttempts < 1 ||
      typeof now !== "function" || typeof random !== "function" || typeof canSend !== "function") {
    throw new Error("A valid bounded retry policy and clock are required");
  }
  let activeOwner = ownerId;
  let paused = false;
  const queue = [];
  const acknowledged = new Set();

  function enqueue(operation) {
    if (paused) throw new Error("Sync is paused");
    if (!operation?.id || !operation.collectionId || !operation.type) throw new Error("Operation identity and target are required");
    if (operation.ownerId !== activeOwner) throw new Error("Operation belongs to a different account");
    if (acknowledged.has(operation.id) || queue.some(item => item.id === operation.id)) return false;
    queue.push({ ...structuredClone(operation), attempts: 0, nextDelayMs: 0, nextAttemptAt: 0, state: "pending" });
    return true;
  }

  async function flush(authenticatedUserId) {
    if (paused) return { state: "paused", processed: 0, pending: queue.length };
    if (!authenticatedUserId || authenticatedUserId !== activeOwner) {
      paused = true;
      return { state: "account-mismatch", processed: 0, pending: queue.length };
    }
    let processed = 0;
    if (!canSend()) return { state: "offline", processed, pending: queue.length };
    for (let index = 0; index < queue.length;) {
      if (!canSend()) return { state: "offline", processed, pending: queue.length };
      const item = queue[index];
      // Conflicts are quarantined until explicit review; never retry or pass them automatically.
      if (item.state === "conflicted" || item.state === "failed") break;
      if (item.nextAttemptAt > now()) {
        return { state: "waiting", processed, pending: queue.length, nextAttemptAt: item.nextAttemptAt };
      }
      if (item.ownerId !== authenticatedUserId) {
        paused = true;
        return { state: "account-mismatch", processed, pending: queue.length };
      }
      item.state = "sending";
      let result;
      try {
        result = await adapter.applyOperation(structuredClone(item), authenticatedUserId);
      } catch (error) {
        result = { status: "retryable", reason: String(error?.message || error) };
      }
      if (result?.status === "acknowledged" && result.operationId === item.id) {
        acknowledged.add(item.id);
        queue.splice(index, 1);
        processed++;
        continue;
      }
      if (result?.status === "conflict") {
        item.state = "conflicted";
        item.conflict = structuredClone(result.snapshot ?? null);
        break;
      }
      if (result?.status === "permanent") {
        item.state = "failed";
        item.failureKind = "permanent";
        item.lastError = String(result.code || "Permanent sync failure");
        index++;
        continue;
      }
      if (result?.status === "retryable") {
        item.attempts++;
        item.nextDelayMs = Math.min(retryPolicy.baseDelayMs * (2 ** Math.max(0, item.attempts - 1)), retryPolicy.maxDelayMs);
        const jitter = 0.8 + Math.max(0, Math.min(1, random())) * 0.4;
        const serverDelay = Number.isSafeInteger(result.retryAfterMs) && result.retryAfterMs >= 0
          ? Math.min(result.retryAfterMs, retryPolicy.maxDelayMs) : 0;
        item.nextDelayMs = Math.min(retryPolicy.maxDelayMs, Math.max(serverDelay, Math.round(item.nextDelayMs * jitter)));
        item.nextAttemptAt = now() + item.nextDelayMs;
        item.lastError = String(result.reason || "Temporary sync failure");
        if (item.attempts >= retryPolicy.maxAttempts) {
          item.state = "failed";
          item.failureKind = "retry_exhausted";
          index++;
          continue;
        }
        item.state = "pending";
        break;
      }
      item.state = "failed";
      item.failureKind = "permanent";
      item.lastError = "Unexpected adapter response";
      index++;
    }
    return { state: "complete", processed, pending: queue.length };
  }

  function retryFailed(operationId) {
    const item = queue.find(entry => entry.id === operationId);
    if (!item || item.state !== "failed" || item.failureKind !== "retry_exhausted") {
      throw new Error("Only an exhausted retryable operation can be manually retried");
    }
    item.state = "pending";
    item.failureKind = null;
    item.attempts = 0;
    item.nextDelayMs = 0;
    item.nextAttemptAt = 0;
    item.lastError = null;
    return { status: "retry-queued", operationId, preservedIdempotencyKey: true };
  }

  function pause() {
    paused = true;
    return { state: "paused", pending: queue.length };
  }

  function resume(authenticatedUserId) {
    if (authenticatedUserId !== activeOwner) throw new Error("Cannot resume sync for a different account");
    paused = false;
  }

  function switchAccount(nextOwnerId) {
    if (!nextOwnerId) throw new Error("A signed-in account is required");
    // Pending work is quarantined, never rebound to the next account.
    paused = true;
    return { state: "account-switch-required", pendingOwnerId: activeOwner, pending: queue.length, nextOwnerId };
  }

  const resolvedConflicts = [];

  function replaceConflicted(operationId, replacement) {
    const index = queue.findIndex(item => item.id === operationId);
    if (index < 0 || queue[index].state !== "conflicted") {
      throw new Error("Only a queued conflicted operation can be replaced");
    }
    const original = queue[index];
    if (!replacement?.id || replacement.id === operationId ||
        replacement.ownerId !== activeOwner ||
        replacement.collectionId !== original.collectionId ||
        !replacement.type) {
      throw new Error("Replacement must use a fresh ID and the same account and collection");
    }
    if (acknowledged.has(replacement.id) || queue.some(item => item.id === replacement.id)) {
      throw new Error("Replacement operation ID is already in use");
    }
    resolvedConflicts.push({
      operation: structuredClone(original),
      resolution: "replaced",
      replacementId: replacement.id,
    });
    queue.splice(index, 1, {
      ...structuredClone(replacement),
      attempts: 0,
      nextDelayMs: 0,
      nextAttemptAt: 0,
      state: "pending",
    });
    return { status: "replacement-queued", replacedOperationId: operationId, operationId: replacement.id };
  }

  function replaceConflictedBatch(operationId, replacements) {
    const index = queue.findIndex(item => item.id === operationId);
    if (index < 0 || queue[index].state !== "conflicted") {
      throw new Error("Only a queued conflicted operation can be replaced");
    }
    if (!Array.isArray(replacements) || replacements.length === 0) {
      throw new Error("A non-empty replacement batch is required");
    }
    const original = queue[index];
    const ids = new Set();
    let expectedRevision = replacements[0]?.baseRevision;
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw new Error("Replacement batch must start at a valid server revision");
    }
    const normalized = replacements.map((replacement, position) => {
      if (!replacement?.id || replacement.id === operationId ||
          replacement.ownerId !== activeOwner ||
          replacement.collectionId !== original.collectionId ||
          !replacement.type || !Number.isSafeInteger(replacement.baseRevision) ||
          replacement.baseRevision !== expectedRevision + position ||
          !replacement.payload || typeof replacement.payload !== "object" ||
          Array.isArray(replacement.payload)) {
        throw new Error("Every replacement must preserve account/collection scope and use sequential revisions");
      }
      if (ids.has(replacement.id) || acknowledged.has(replacement.id) ||
          queue.some(item => item.id === replacement.id)) {
        throw new Error("Replacement operation IDs must be fresh and unique");
      }
      ids.add(replacement.id);
      return {
        ...structuredClone(replacement),
        attempts: 0,
        nextDelayMs: 0,
        nextAttemptAt: 0,
        state: "pending",
      };
    });
    resolvedConflicts.push({
      operation: structuredClone(original),
      resolution: "replaced_batch",
      replacementIds: normalized.map(item => item.id),
    });
    queue.splice(index, 1, ...normalized);
    return {
      status: "replacement-batch-queued",
      replacedOperationId: operationId,
      operationIds: normalized.map(item => item.id),
    };
  }

  function discardConflicted(operationId, reason = "already_applied") {
    const index = queue.findIndex(item => item.id === operationId);
    if (index < 0 || queue[index].state !== "conflicted") {
      throw new Error("Only a queued conflicted operation can be resolved");
    }
    const [original] = queue.splice(index, 1);
    resolvedConflicts.push({ operation: structuredClone(original), resolution: reason });
    return { status: "resolved", operationId, reason };
  }

  function inspect() {
    return {
      ownerId: activeOwner,
      paused,
      queue: structuredClone(queue),
      acknowledged: [...acknowledged],
      resolvedConflicts: structuredClone(resolvedConflicts),
    };
  }

  function restore(snapshot) {
    if (!snapshot || snapshot.ownerId !== activeOwner ||
        !Array.isArray(snapshot.queue) || !Array.isArray(snapshot.acknowledged) ||
        !Array.isArray(snapshot.resolvedConflicts)) {
      throw new Error("Persisted sync snapshot does not match the active account or schema");
    }
    const ids = new Set();
    const restoredQueue = snapshot.queue.map(item => {
      if (!item || item.ownerId !== activeOwner || !item.id || !item.collectionId ||
          !item.type || !Number.isSafeInteger(item.attempts) || item.attempts < 0 ||
          !Number.isSafeInteger(item.nextDelayMs) || item.nextDelayMs < 0 ||
          (item.nextAttemptAt !== undefined && (!Number.isSafeInteger(item.nextAttemptAt) || item.nextAttemptAt < 0)) ||
          !["pending", "sending", "conflicted", "failed"].includes(item.state) ||
          ids.has(item.id)) throw new Error("Persisted queue contains an invalid or cross-account operation");
      ids.add(item.id);
      const restored = structuredClone(item);
      if (restored.state === "sending") restored.state = "pending";
      if (restored.nextAttemptAt === undefined) restored.nextAttemptAt = 0;
      return restored;
    });
    const restoredAcknowledged = new Set();
    for (const id of snapshot.acknowledged) {
      if (typeof id !== "string" || !id || ids.has(id) || restoredAcknowledged.has(id)) {
        throw new Error("Persisted acknowledgement ledger is invalid");
      }
      restoredAcknowledged.add(id);
    }
    queue.splice(0, queue.length, ...restoredQueue);
    acknowledged.clear();
    for (const id of restoredAcknowledged) acknowledged.add(id);
    resolvedConflicts.splice(0, resolvedConflicts.length, ...structuredClone(snapshot.resolvedConflicts));
    paused = snapshot.paused === true;
    return inspect();
  }

  return Object.freeze({ enqueue, flush, retryFailed, pause, resume, switchAccount, replaceConflicted, replaceConflictedBatch, discardConflicted, inspect, restore });
}
