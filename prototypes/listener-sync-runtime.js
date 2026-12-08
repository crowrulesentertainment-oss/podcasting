import { createAuthSyncOrchestrator } from "./listener-sync-auth-orchestrator.js";
import { createPersistentSyncClient, createIndexedDbSyncStore } from "./collection-sync-indexeddb.js";
import { createQueueSupabaseAdapter } from "./collection-sync-supabase-bridge.js";
import { createBrowserConnectivity } from "./listener-sync-connectivity.js";

/**
 * Composition root for Listener Studio collection sync.
 * Queue persistence is local; repository calls remain user-scoped.
 * Flush is explicit and is never scheduled automatically.
 */
export function createListenerSyncRuntime({
  supabase,
  repository,
  indexedDB = globalThis.indexedDB,
  locks,
  databaseName = "crowrules-listener-sync",
  storeFactory = createIndexedDbSyncStore,
  onStatus = () => {},
  connectivitySource = globalThis.window,
}) {
  if (!supabase?.auth || typeof supabase.auth.getSession !== "function" ||
      typeof supabase.auth.onAuthStateChange !== "function" ||
      !repository || typeof repository.applyOperation !== "function") {
    throw new TypeError("Supabase Auth and a user-scoped collection repository are required");
  }

  const network = createBrowserConnectivity({ target: connectivitySource });
  const stores = new Map();
  const queues = new Map();
  let disposed = false;

  function storeFor(ownerId) {
    if (!stores.has(ownerId)) {
      stores.set(ownerId, storeFactory({ indexedDB, databaseName: databaseName + ":" + ownerId }));
    }
    return stores.get(ownerId);
  }

  async function currentSession(ownerId) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.access_token || data.session.user?.id !== ownerId) {
      throw new Error("The authenticated session no longer matches the queued account");
    }
    return data.session;
  }

  async function createQueueForUser(ownerId) {
    if (disposed) throw new Error("Listener sync runtime is disposed");
    if (queues.has(ownerId)) return queues.get(ownerId);
    const adapter = createQueueSupabaseAdapter({
      repository,
      getAccessToken: async ({ ownerId: requestedOwnerId }) => {
        if (requestedOwnerId !== ownerId) throw new Error("Account mismatch");
        const session = await currentSession(ownerId);
        return session.access_token;
      },
    });
    const queue = createPersistentSyncClient({
      ownerId,
      adapter,
      store: storeFor(ownerId),
      ...(locks !== undefined ? { locks } : {}),
      canSend: () => network.isOnline(),
    });
    queues.set(ownerId, queue);
    return queue;
  }

  network.subscribe((online) => onStatus({ state: online ? "online-awaiting-user" : "offline", userActionRequired: online }));
  onStatus({ state: network.isOnline() ? "online-awaiting-user" : "offline", userActionRequired: network.isOnline() });

  const orchestrator = createAuthSyncOrchestrator({
    auth: supabase.auth,
    createQueueForUser,
    onStatus,
  });

  async function initialize() {
    if (disposed) throw new Error("Listener sync runtime is disposed");
    return orchestrator.initialize();
  }

  async function enqueue(operation) {
    if (disposed) throw new Error("Listener sync runtime is disposed");
    const active = orchestrator.current();
    if (!active.authenticated || !active.queue) throw new Error("Sign in before queueing Listener Studio changes");
    if (operation?.ownerId !== active.ownerId) throw new Error("Operation account does not match the active session");
    return active.queue.enqueue(operation);
  }

  async function flush() {
    if (disposed) return { state: "disposed", processed: 0, pending: 0 };
    if (!network.isOnline()) return { state: "offline", processed: 0, pending: orchestrator.current().queue?.client.inspect().queue.length ?? 0 };
    const active = orchestrator.current();
    if (!active.authenticated || !active.queue) return { state: "signed-out", processed: 0, pending: 0 };
    try {
      await currentSession(active.ownerId);
    } catch {
      return { state: "session-mismatch", processed: 0, pending: active.queue.client.inspect().queue.length };
    }
    return active.queue.flush(active.ownerId);
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    network.dispose();
    await orchestrator.dispose();
  }

  return Object.freeze({
    initialize,
    current: () => orchestrator.current(),
    connectivity: () => network.isOnline(),
    enqueue,
    flush,
    dispose,
  });
}
