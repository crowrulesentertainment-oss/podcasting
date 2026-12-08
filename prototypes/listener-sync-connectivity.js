/**
 * @param {{target?: {navigator?: {onLine?: boolean}, addEventListener?: (type:string, listener:()=>void)=>void, removeEventListener?: (type:string, listener:()=>void)=>void}, initialOnline?: boolean}} options
 * Browser connectivity is advisory: online means the browser reports a network
 * interface, not that the Supabase endpoint is reachable.
 */
export function createBrowserConnectivity({ target = globalThis.window, initialOnline } = {}) {
  let online = initialOnline === undefined ? target?.navigator?.onLine !== false : Boolean(initialOnline);
  const listeners = new Set();
  const publish = (next) => {
    const value = Boolean(next);
    if (value === online) return;
    online = value;
    for (const listener of [...listeners]) {
      try { listener(online); } catch { /* observers cannot break connectivity state */ }
    }
  };
  const onOnline = () => publish(true);
  const onOffline = () => publish(false);
  target?.addEventListener?.("online", onOnline);
  target?.addEventListener?.("offline", onOffline);
  return Object.freeze({
    isOnline: () => online,
    subscribe(listener) {
      if (typeof listener !== "function") throw new TypeError("A connectivity listener is required");
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      target?.removeEventListener?.("online", onOnline);
      target?.removeEventListener?.("offline", onOffline);
      listeners.clear();
    },
  });
}
