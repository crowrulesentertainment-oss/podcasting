/**
 * Account-scoped lifecycle coordinator for persistent Listener Studio sync.
 * Auth events are serialized; stale initial-session reads cannot override a
 * newer auth event. The queue factory is called once per user ID.
 */
export function createAuthSyncOrchestrator({ auth, createQueueForUser, onStatus = () => {} }) {
  if (!auth || typeof auth.getSession !== "function" ||
      typeof auth.onAuthStateChange !== "function" ||
      typeof createQueueForUser !== "function") {
    throw new TypeError("Supabase Auth and a per-user queue factory are required");
  }

  const queues = new Map();
  let activeUserId = null;
  let activeQueue = null;
  let eventVersion = 0;
  let transition = Promise.resolve();
  let subscription = null;
  let initialized = false;
  let disposed = false;

  function status(value) {
    try { onStatus(Object.freeze({ ...value })); } catch { /* observers cannot break auth safety */ }
  }

  function enqueueTransition(session, source, version) {
    transition = transition.then(async () => {
      if (disposed || version !== eventVersion) return { status: "stale-event-ignored" };
      const nextUserId = session?.user?.id || null;
      if (!nextUserId) {
        if (activeQueue) {
          await activeQueue.signOut();
          activeQueue = null;
          activeUserId = null;
        }
        status({ state: "signed-out", source });
        return { status: "signed-out" };
      }

      if (activeUserId === nextUserId && activeQueue) {
        status({ state: "authenticated", ownerId: nextUserId, source, restored: true });
        return { status: "already-active", ownerId: nextUserId };
      }

      if (activeQueue && activeUserId !== nextUserId) {
        await activeQueue.signOut();
        activeQueue = null;
        activeUserId = null;
      }
      if (disposed || version !== eventVersion) return { status: "stale-event-ignored" };

      let queue = queues.get(nextUserId);
      if (!queue) {
        queue = await createQueueForUser(nextUserId);
        if (!queue || typeof queue.restore !== "function" ||
            typeof queue.resume !== "function" || typeof queue.signOut !== "function") {
          throw new TypeError("Queue factory must return a persistent sync client");
        }
        queues.set(nextUserId, queue);
      }
      if (disposed || version !== eventVersion) {
        await queue.signOut();
        return { status: "stale-event-ignored" };
      }

      const restored = await queue.restore(nextUserId);
      if (disposed || version !== eventVersion) {
        await queue.signOut();
        return { status: "stale-event-ignored" };
      }
      if (restored?.status === "recovery-required" || restored?.status === "account-mismatch" ||
          restored?.status === "authentication-required") {
        status({ state: "recovery-required", ownerId: nextUserId, source });
        return { status: restored.status, ownerId: nextUserId };
      }
      await queue.resume(nextUserId);
      if (disposed || version !== eventVersion) {
        await queue.signOut();
        return { status: "stale-event-ignored" };
      }
      activeUserId = nextUserId;
      activeQueue = queue;
      status({ state: "authenticated", ownerId: nextUserId, source, restored: restored?.status === "restored" });
      return { status: "authenticated", ownerId: nextUserId, restored: restored?.status ?? "unknown" };
    }).catch(error => {
      status({ state: "error", source, reason: "queue_lifecycle_failed" });
      return { status: "error", reason: "queue_lifecycle_failed" };
    });
    return transition;
  }

  async function initialize() {
    if (initialized) return { status: "already-initialized" };
    if (disposed) throw new Error("Orchestrator is disposed");
    initialized = true;
    const subscribeVersion = eventVersion;
    const registration = auth.onAuthStateChange((event, session) => {
      eventVersion++;
      enqueueTransition(session, event, eventVersion);
    });
    subscription = registration?.data?.subscription ?? registration?.subscription ?? null;

    let result;
    try {
      result = await auth.getSession();
    } catch {
      status({ state: "error", source: "initial-session", reason: "session_unavailable" });
      return { status: "session-unavailable" };
    }
    if (result?.error) {
      status({ state: "error", source: "initial-session", reason: "session_unavailable" });
      return { status: "session-unavailable" };
    }
    if (eventVersion !== subscribeVersion) {
      await transition;
      return { status: "superseded-by-auth-event" };
    }
    const version = ++eventVersion;
    return enqueueTransition(result?.data?.session ?? null, "initial-session", version);
  }

  function current() {
    return Object.freeze({ ownerId: activeUserId, queue: activeQueue, authenticated: Boolean(activeUserId && activeQueue) });
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    eventVersion++;
    try { subscription?.unsubscribe?.(); } catch { /* best effort unsubscribe */ }
    await transition;
    if (activeQueue) await activeQueue.signOut();
    activeQueue = null;
    activeUserId = null;
    status({ state: "disposed" });
  }

  return Object.freeze({ initialize, current, dispose });
}
