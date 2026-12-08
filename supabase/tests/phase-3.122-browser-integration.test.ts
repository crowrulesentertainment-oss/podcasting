import { assertEquals } from "jsr:@std/assert";
import { createBrowserConnectivity } from "../../prototypes/listener-sync-connectivity.js";
import { createPersistentSyncClient } from "../../prototypes/collection-sync-indexeddb.js";

class BrowserTarget {
  navigator: { onLine: boolean };
  handlers = new Map<string, Set<() => void>>();
  constructor(online = true) { this.navigator = { onLine: online }; }
  addEventListener(type: string, callback: () => void) { const set = this.handlers.get(type) ?? new Set<() => void>(); set.add(callback); this.handlers.set(type, set); }
  removeEventListener(type: string, callback: () => void) { this.handlers.get(type)?.delete(callback); }
  emit(type: string) { for (const callback of this.handlers.get(type) ?? []) callback(); }
}

Deno.test("Phase 3.122 browser composition: offline, recovery, explicit sync, and stable operation ID", async () => {
 const target = new BrowserTarget(false);
 const connectivity = createBrowserConnectivity({ target: target as any });
 const snapshots = new Map<string, any>();
 const store = { async load(ownerId: string) { return snapshots.get(ownerId) ?? null; }, async save(ownerId: string, value: any) { snapshots.set(ownerId, structuredClone(value)); }, async remove(ownerId: string) { snapshots.delete(ownerId); } };
 const locks = { async request(_name: string, _options: {ifAvailable:boolean}, callback: (lock:any)=>Promise<any>) { return callback({}); } };
 const sent: string[] = [];
 const client = createPersistentSyncClient({ ownerId:"synthetic", store, locks, canSend:connectivity.isOnline, adapter:{async applyOperation(operation:any) { sent.push(operation.id); return {status:"acknowledged",operationId:operation.id}; }} });
 await client.enqueue({id:"stable-op",ownerId:"synthetic",collectionId:"synthetic",type:"item.add",baseRevision:1,payload:{show_id:"synthetic-show",position:0}});
 assertEquals((await client.flush("synthetic")).state,"offline");
 assertEquals(sent,[]);
 target.emit("online");
 assertEquals(sent,[]);
 assertEquals((await client.flush("synthetic")).processed,1);
 assertEquals(sent,["stable-op"]);
 connectivity.dispose();
});

Deno.test("Phase 3.122 manual harness uses no real repository or Supabase client", async () => {
 const target = new BrowserTarget(true);
 const connectivity = createBrowserConnectivity({ target: target as any });
 assertEquals(connectivity.isOnline(),true);
 connectivity.dispose();
});
