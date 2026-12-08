import { createPersistentSyncClient } from "./collection-sync-indexeddb.js";

const ALLOWED = new Set(["episode.add", "episode.remove", "episode.reorder", "playlist.update", "playlist.delete"]);
const clone = value => structuredClone(value);

/** @param {{ownerId:string,store:{load:(ownerId:string)=>Promise<any>},syncClient:{client:any,persist:()=>Promise<any>},locks?:any}} options */
/**
 * Idempotent handoff adapter from the playlist dependency queue to the persistent sync queue.
 * It reloads the latest sync snapshot while holding the same per-owner sync lock used by flush().
 */
export function createPlaylistSyncHandoff({ ownerId, store, syncClient, locks = globalThis.navigator?.locks } = {}) {
  if (!ownerId || !store || typeof store.load !== "function" || !syncClient?.client || typeof syncClient.persist !== "function") {
    throw new TypeError("Owner, persistent sync store, and persistent sync client are required");
  }
  if (!locks || typeof locks.request !== "function") throw new Error("Web Locks are unavailable; playlist handoff fails closed");
  async function enqueueDependent(item, authenticatedOwnerId) {
    if (authenticatedOwnerId !== ownerId || item?.ownerId !== ownerId) throw new Error("Playlist handoff account mismatch");
    if (!item.id || !item.playlistId || !ALLOWED.has(item.type) || !item.payload || typeof item.payload !== "object" || Array.isArray(item.payload)) {
      throw new Error("Invalid dependent playlist operation");
    }
    return locks.request("crowrules-listener-sync:" + ownerId, { mode: "exclusive", ifAvailable: true }, async lock => {
      if (!lock) throw new Error("Persistent sync queue is locked by another tab; handoff remains pending");
      const snapshot = await store.load(ownerId);
      if (snapshot) syncClient.client.restore(snapshot);
      const operation = { id: item.id, ownerId, collectionId: item.playlistId, type: item.type, payload: clone(item.payload) };
      const current = syncClient.client.inspect();
      const existing = current.queue.find(entry => entry.id === item.id);
      if (existing) {
        const same = existing.ownerId === operation.ownerId && existing.collectionId === operation.collectionId && existing.type === operation.type && JSON.stringify(existing.payload) === JSON.stringify(operation.payload);
        if (!same) throw new Error("Dependent operation ID is already queued with a different payload");
        return { status: "already-queued", operationId: item.id };
      }
      if (current.acknowledged.includes(item.id)) return { status: "already-acknowledged", operationId: item.id };
      const added = syncClient.client.enqueue(operation);
      if (!added) return { status: "already-present", operationId: item.id };
      await syncClient.persist();
      return { status: "queued", operationId: item.id };
    });
  }
  return Object.freeze({ enqueueDependent });
}