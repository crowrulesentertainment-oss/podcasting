import { createSyncClient } from "./collection-sync-client.js";

const STORE_NAME = "accountQueues";
const STORE_VERSION = 1;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"));
  });
}

export function createIndexedDbSyncStore({ indexedDB = globalThis.indexedDB, databaseName = "crowrules-listener-sync" } = {}) {
  if (!indexedDB || typeof indexedDB.open !== "function") {
    throw new Error("IndexedDB is unavailable in this browser");
  }
  let databasePromise;
  function database() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(databaseName, STORE_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "ownerId" });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not open local sync database"));
        request.onblocked = () => reject(new Error("Local sync database upgrade is blocked by another tab"));
      });
    }
    return databasePromise;
  }
  return Object.freeze({
    async load(ownerId) {
      if (!ownerId) throw new Error("An account ID is required");
      const db = await database();
      const tx = db.transaction(STORE_NAME, "readonly");
      const done = transactionDone(tx);
      const record = await requestResult(tx.objectStore(STORE_NAME).get(ownerId));
      await done;
      return record?.snapshot ?? null;
    },
    async save(ownerId, snapshot) {
      if (!ownerId || snapshot?.ownerId !== ownerId) throw new Error("Cannot persist another account's sync queue");
      const db = await database();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const done = transactionDone(tx);
      tx.objectStore(STORE_NAME).put({ ownerId, snapshot: structuredClone(snapshot), updatedAt: new Date().toISOString() });
      await done;
    },
    async remove(ownerId) {
      if (!ownerId) throw new Error("An account ID is required");
      const db = await database();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const done = transactionDone(tx);
      tx.objectStore(STORE_NAME).delete(ownerId);
      await done;
    },
  });
}

/**
 * @param {{ownerId: string, adapter: {applyOperation: (operation: any, authenticatedUserId: string) => Promise<any>}, store: {load: (ownerId: string) => Promise<any>, save: (ownerId: string, snapshot: any) => Promise<void>}, retryPolicy?: {baseDelayMs: number, maxDelayMs: number, maxAttempts: number}}} options
 */
export function createPersistentSyncClient(options) {
  const { ownerId, adapter, store, retryPolicy } = options;
  if (!store || typeof store.load !== "function" || typeof store.save !== "function") {
    throw new TypeError("A per-account sync store is required");
  }
  const client = createSyncClient({ ownerId, adapter, ...(retryPolicy ? { retryPolicy } : {}) });
  async function persist() {
    const snapshot = client.inspect();
    await store.save(ownerId, snapshot);
    return snapshot;
  }
  async function restore() {
    const snapshot = await store.load(ownerId);
    if (!snapshot) return { status: "empty", snapshot: client.inspect() };
    const restored = client.restore(snapshot);
    // Persist normalized state (e.g. interrupted 'sending' becomes 'pending').
    await persist();
    return { status: "restored", snapshot: restored };
  }
  return Object.freeze({
    client,
    persist,
    restore,
    async enqueue(operation) {
      const added = client.enqueue(operation);
      if (added) await persist();
      return added;
    },
    async flush(authenticatedUserId) {
      // Save the pending state before network activity. If the page closes
      // mid-request, restart retries the same idempotency key safely.
      await persist();
      const result = await client.flush(authenticatedUserId);
      await persist();
      return result;
    },
    async resume(authenticatedUserId) {
      client.resume(authenticatedUserId);
      await persist();
    },
    async switchAccount(nextOwnerId) {
      const result = client.switchAccount(nextOwnerId);
      await persist();
      return result;
    },
  });
}
