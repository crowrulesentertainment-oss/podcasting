// In-memory client sync coordinator contract. No browser storage, timers, or network.
export const RETRY_POLICY = Object.freeze({ baseDelayMs: 1000, maxDelayMs: 30000, maxAttempts: 5 });

/**
 * @param {{ownerId: string, adapter: {applyOperation: (operation: any, authenticatedUserId: string) => Promise<any>}, retryPolicy?: {baseDelayMs: number, maxDelayMs: number, maxAttempts: number}}} options
 */
export function createSyncClient(options) {
  const { ownerId, adapter, retryPolicy = RETRY_POLICY } = options;
  if (!ownerId || !adapter || typeof adapter.applyOperation !== "function") {
    throw new Error("An authenticated owner and sync adapter are required");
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
    queue.push({ ...structuredClone(operation), attempts: 0, nextDelayMs: 0, state: "pending" });
    return true;
  }

  async function flush(authenticatedUserId) {
    if (paused) return { state: "paused", processed: 0, pending: queue.length };
    if (!authenticatedUserId || authenticatedUserId !== activeOwner) {
      paused = true;
      return { state: "account-mismatch", processed: 0, pending: queue.length };
    }
    let processed = 0;
    for (let index = 0; index < queue.length;) {
      const item = queue[index];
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
        index++;
        continue;
      }
      if (result?.status === "retryable") {
        item.attempts++;
        item.state = item.attempts >= retryPolicy.maxAttempts ? "failed" : "pending";
        item.nextDelayMs = Math.min(retryPolicy.baseDelayMs * (2 ** Math.max(0, item.attempts - 1)), retryPolicy.maxDelayMs);
        item.lastError = String(result.reason || "Temporary sync failure");
        index++;
        continue;
      }
      item.state = "failed";
      item.lastError = "Unexpected adapter response";
      index++;
    }
    return { state: "complete", processed, pending: queue.length };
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

  function inspect() {
    return { ownerId: activeOwner, paused, queue: structuredClone(queue), acknowledged: [...acknowledged] };
  }

  return Object.freeze({ enqueue, flush, resume, switchAccount, inspect });
}
