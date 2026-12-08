/**
 * End-to-end episode-playlist sync composition.
 * All persistence, locks, and network adapters are injected; no production wiring.
 */
/** @param {{ownerId:string,dependencyQueue:any,syncClient:any,handoff:any,isOnline?:()=>boolean}} options */
export function createPlaylistFullSyncIntegration({ ownerId, dependencyQueue, syncClient, handoff, isOnline = () => true } = {}) {
  if (!ownerId || !dependencyQueue || !syncClient || !handoff ||
      typeof dependencyQueue.restore !== "function" || typeof dependencyQueue.createIntent !== "function" ||
      typeof dependencyQueue.addDependent !== "function" || typeof dependencyQueue.syncCreation !== "function" ||\n      typeof dependencyQueue.retryCreation !== "function" ||
      typeof syncClient.restore !== "function" || typeof syncClient.flush !== "function" ||
      typeof handoff.enqueueDependent !== "function" || typeof isOnline !== "function") {
    throw new TypeError("Owner, playlist dependency queue, persistent sync client, handoff, and connectivity check are required");
  }
  let restoredOwner = null;
  function assertOwner(authenticatedOwnerId) {
    if (authenticatedOwnerId !== ownerId || restoredOwner !== ownerId) {
      throw new Error("Playlist full-sync account mismatch or queue not restored");
    }
  }
  async function restore(authenticatedOwnerId) {
    if (authenticatedOwnerId !== ownerId) throw new Error("Playlist full-sync account mismatch");
    const sync = await syncClient.restore(authenticatedOwnerId);
    if (sync?.status === "account-mismatch" || sync?.status === "recovery-required") {
      return { state: "sync-recovery-required", sync };
    }
    const dependencies = await dependencyQueue.restore(authenticatedOwnerId);
    if (dependencies?.state === "locked-by-another-tab") return { state: "locked-by-another-tab" };
    restoredOwner = ownerId;
    return { state: "restored", sync, dependencies };
  }
  async function createPlaylist(authenticatedOwnerId, intent) {
    assertOwner(authenticatedOwnerId);
    return dependencyQueue.createIntent(authenticatedOwnerId, intent);
  }
  async function queueEpisodeOperation(authenticatedOwnerId, operation) {
    assertOwner(authenticatedOwnerId);
    return dependencyQueue.addDependent(authenticatedOwnerId, operation);
  }
  async function retryPlaylistCreation(authenticatedOwnerId) {\n    assertOwner(authenticatedOwnerId);\n    return dependencyQueue.retryCreation(authenticatedOwnerId);\n  }\n  async function syncNow(authenticatedOwnerId) {
    assertOwner(authenticatedOwnerId);
    if (!isOnline()) return { state: "offline", userActionRequired: true };
    const snapshot = dependencyQueue.inspect();
    if (snapshot.creation && snapshot.creation.state !== "acknowledged") {
      const creation = await dependencyQueue.syncCreation(authenticatedOwnerId);
      if (creation.state !== "acknowledged") return { state: "creation-blocked", creation };
    }
    const queue = syncClient.client?.inspect?.().queue ?? [];
    if (queue.length === 0) return { state: "complete", processed: 0, pending: 0 };
    const result = await syncClient.flush(authenticatedOwnerId);
    return { state: "sync-finished", creation: snapshot.creation ? "acknowledged-or-previously-acknowledged" : "not-needed", result };
  }
  return Object.freeze({
    restore, createPlaylist, queueEpisodeOperation, retryPlaylistCreation, syncNow,
    inspect: () => ({ dependencies: dependencyQueue.inspect(), sync: syncClient.client?.inspect?.() ?? null }),
  });
}
