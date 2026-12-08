import { createPlaylistDependencyQueue } from "./playlist-create-dependency-queue.js";

const STORE = "playlistDependencies";
const VERSION = 1;
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}
function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}
function clone(value) {
  if (typeof structuredClone !== "function") throw new Error("Safe structured cloning is unavailable");
  return structuredClone(value);
}

export function createIndexedDbPlaylistDependencyStore({ indexedDB = globalThis.indexedDB, databaseName = "crowrules-playlist-dependencies" } = {}) {
  if (!indexedDB || typeof indexedDB.open !== "function") throw new Error("IndexedDB is unavailable");
  let dbPromise;
  function database() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "ownerId" });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); dbPromise = undefined; };
        resolve(db);
      };
      request.onerror = () => { dbPromise = undefined; reject(request.error || new Error("Could not open playlist dependency database")); };
      request.onblocked = () => { dbPromise = undefined; reject(new Error("Playlist dependency database upgrade is blocked by another tab")); };
    });
    return dbPromise;
  }
  return Object.freeze({
    async load(ownerId) {
      if (!ownerId) throw new Error("An account ID is required");
      const db = await database(); const tx = db.transaction(STORE, "readonly"); const done = transactionDone(tx);
      const record = await requestResult(tx.objectStore(STORE).get(ownerId)); await done;
      return record?.snapshot ?? null;
    },
    async save(ownerId, snapshot) {
      if (!ownerId || snapshot?.ownerId !== ownerId) throw new Error("Cannot persist another account's playlist intents");
      const db = await database(); const tx = db.transaction(STORE, "readwrite"); const done = transactionDone(tx);
      tx.objectStore(STORE).put({ ownerId, snapshot: clone(snapshot), updatedAt: new Date().toISOString() });
      await done;
    },
    async remove(ownerId) {
      if (!ownerId) throw new Error("An account ID is required");
      const db = await database(); const tx = db.transaction(STORE, "readwrite"); const done = transactionDone(tx);
      tx.objectStore(STORE).delete(ownerId); await done;
    },
    async close() { if (dbPromise) { const db = await dbPromise; db.close(); dbPromise = undefined; } },
  });
}

/** Every mutation reloads the latest owner snapshot while holding the same cross-tab lock. */
/** @param {{ownerId:string,createPlaylist:Function,enqueueDependent:Function,indexedDB?:any,databaseName?:string,locks?:any}} options */
export function createIndexedDbPlaylistDependencyQueue({ ownerId, createPlaylist, enqueueDependent, indexedDB, databaseName, locks = globalThis.navigator?.locks } = {}) {
  if (!ownerId) throw new TypeError("An authenticated owner ID is required");
  if (!locks || typeof locks.request !== "function") throw new Error("Web Locks are unavailable; playlist dependency synchronization fails closed");
  const store = createIndexedDbPlaylistDependencyStore({ ...(indexedDB ? { indexedDB } : {}), ...(databaseName ? { databaseName } : {}) });
  const queue = createPlaylistDependencyQueue({ ownerId, store, createPlaylist, enqueueDependent });
  async function exclusive(authenticatedOwnerId, action) {
    if (authenticatedOwnerId !== ownerId) throw new Error("Playlist dependency queue account mismatch");
    return locks.request("crowrules-playlist-dependencies:" + ownerId, { mode: "exclusive", ifAvailable: true }, async lock => {
      if (!lock) return { state: "locked-by-another-tab" };
      await queue.restore(authenticatedOwnerId);
      return action();
    });
  }
  return Object.freeze({
    restore: authenticatedOwnerId => exclusive(authenticatedOwnerId, async () => ({ state: "restored", snapshot: queue.inspect() })),
    createIntent: (authenticatedOwnerId, intent) => exclusive(authenticatedOwnerId, () => queue.createIntent(authenticatedOwnerId, intent)),
    addDependent: (authenticatedOwnerId, intent) => exclusive(authenticatedOwnerId, () => queue.addDependent(authenticatedOwnerId, intent)),
    syncCreation: authenticatedOwnerId => exclusive(authenticatedOwnerId, () => queue.syncCreation(authenticatedOwnerId)),
    retryCreation: authenticatedOwnerId => exclusive(authenticatedOwnerId, () => queue.retryCreation(authenticatedOwnerId)),
    inspect: () => queue.inspect(),
    close: () => store.close(),
  });
}