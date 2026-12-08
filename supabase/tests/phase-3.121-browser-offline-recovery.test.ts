import { assertEquals } from "jsr:@std/assert";
import { createBrowserConnectivity } from "../../prototypes/listener-sync-connectivity.js";
import { createSyncClient } from "../../prototypes/collection-sync-client.js";
import { createPersistentSyncClient } from "../../prototypes/collection-sync-indexeddb.js";
import { deriveListenerSyncView } from "../../prototypes/listener-sync-status-model.js";

class FakeWindow {
  navigator: { onLine: boolean };
  listeners: Map<string, Set<() => void>>;
  constructor(online = true) { this.navigator = { onLine: online }; this.listeners = new Map(); }
  addEventListener(type: string, fn: () => void) { const set = this.listeners.get(type) ?? new Set<() => void>(); set.add(fn); this.listeners.set(type, set); }
  removeEventListener(type: string, fn: () => void) { this.listeners.get(type)?.delete(fn); }
  emit(type: string) { for (const fn of this.listeners.get(type) ?? []) fn(); }
}
const operation = (id: string) => ({ id, ownerId: "alice", collectionId: "favorites", type: "item.add", baseRevision: 1, payload: { show_id: "show-" + id, position: 0 } });

Deno.test("connectivity monitor reports transitions and disposes browser listeners", () => {
  const target = new FakeWindow(false);
  const network = createBrowserConnectivity({ target: target as any });
  const seen: boolean[] = [];
  network.subscribe((value: boolean) => seen.push(value));
  assertEquals(network.isOnline(), false);
  target.emit("online");
  assertEquals(network.isOnline(), true);
  target.emit("offline");
  assertEquals(seen, [true, false]);
  network.dispose();
  target.emit("online");
  assertEquals(network.isOnline(), false);
});

Deno.test("offline state prevents adapter calls and online recovery never auto-sends", async () => {
  const target = new FakeWindow(false);
  const network = createBrowserConnectivity({ target });
  let calls = 0;
  const client = createSyncClient({ ownerId: "alice", canSend: network.isOnline, adapter: { async applyOperation(item) { calls++; return { status: "acknowledged", operationId: item.id }; } } });
  client.enqueue(operation("offline-1"));
  assertEquals((await client.flush("alice")).state, "offline");
  assertEquals(calls, 0);
  target.emit("online");
  assertEquals(calls, 0);
  assertEquals(client.inspect().queue[0].id, "offline-1");
  await client.flush("alice");
  assertEquals(calls, 1);
  assertEquals(client.inspect().queue.length, 0);
  network.dispose();
});

Deno.test("offline transition during an in-flight request stops later queue items", async () => {
  const target = new FakeWindow(true);
  const network = createBrowserConnectivity({ target });
  let release!: () => void;
  let calls = 0;
  const gate = new Promise<void>(resolve => { release = () => resolve(); });
  const client = createSyncClient({ ownerId: "alice", canSend: network.isOnline, adapter: { async applyOperation(item) { calls++; if (item.id === "first") { await gate; return { status: "acknowledged", operationId: item.id }; } return { status: "acknowledged", operationId: item.id }; } } });
  client.enqueue(operation("first"));
  client.enqueue(operation("second"));
  const flushing = client.flush("alice");
  await Promise.resolve();
  target.emit("offline");
  release();
  const result = await flushing;
  assertEquals(result.state, "offline");
  assertEquals(calls, 1);
  assertEquals(client.inspect().queue.map(item => item.id), ["second"]);
  target.emit("online");
  assertEquals(calls, 1);
  await client.flush("alice");
  assertEquals(calls, 2);
  network.dispose();
});

Deno.test("persistent queue snapshot survives offline pause and restores with same operation ID", async () => {
  const records = new Map<string, any>();
  const store = { async load(id: string) { return records.get(id) ?? null; }, async save(id: string, value: any) { records.set(id, structuredClone(value)); } };
  const locks = { async request(_name: string, _options: { ifAvailable: boolean }, callback: (lock: any) => Promise<any>) { return callback({}); } };
  const target = new FakeWindow(false);
  const network = createBrowserConnectivity({ target });
  let calls = 0;
  const make = () => createPersistentSyncClient({ ownerId: "alice", store, locks, canSend: network.isOnline, adapter: { async applyOperation(item) { calls++; return { status: "acknowledged", operationId: item.id }; } } });
  const first = make();
  await first.enqueue(operation("persisted-offline"));
  assertEquals((await first.flush("alice")).state, "offline");
  assertEquals(records.get("alice").queue[0].id, "persisted-offline");
  const second = make();
  assertEquals((await second.restore("alice")).status, "restored");
  assertEquals((await second.flush("alice")).state, "offline");
  assertEquals(calls, 0);
  target.emit("online");
  assertEquals(calls, 0);
  await second.flush("alice");
  assertEquals(calls, 1);
  network.dispose();
});

Deno.test("online-awaiting-user status requires an explicit sync action", () => {
  const view = deriveListenerSyncView({ state: "online-awaiting-user", queue: [{ state: "pending" }] });
  assertEquals(view.canSync, true);
  assertEquals(view.isBlocked, false);
  assertEquals(view.label, "Connection restored. Your changes are saved on this device. Select Sync now when you’re ready.");
});
