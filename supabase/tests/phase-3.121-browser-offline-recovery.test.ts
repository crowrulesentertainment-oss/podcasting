import { assertEquals } from "jsr:@std/assert";
import { createBrowserConnectivity } from "../../prototypes/listener-sync-connectivity.js";
import { createSyncClient } from "../../prototypes/collection-sync-client.js";
import { createPersistentSyncClient } from "../../prototypes/collection-sync-indexeddb.js";
import { deriveListenerSyncView } from "../../prototypes/listener-sync-status-model.js";

class FakeWindow {
  constructor(online = true) { this.navigator = { onLine: online }; this.listeners = new Map(); }
  addEventListener(type, fn) { const set = this.listeners.get(type) ?? new Set(); set.add(fn); this.listeners.set(type, set); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  emit(type) { for (const fn of this.listeners.get(type) ?? []) fn(); }
}
const operation = (id) => ({ id, ownerId: "alice", collectionId: "favorites", type: "item.add", baseRevision: 1, payload: { show_id: "show-" + id, position: 0 } });

Deno.test("connectivity monitor reports transitions and disposes browser listeners", () => {
  const target = new FakeWindow(false);
  const network = createBrowserConnectivity({ target });
  const seen = [];
  network.subscribe(value => seen.push(value));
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
  let release;
  let calls = 0;
  const gate = new Promise(resolve => { release = resolve; });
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
  const records = new Map();
  const store = { async load(id) { return records.get(id) ?? null; }, async save(id, value) { records.set(id, structuredClone(value)); } };
  const locks = { async request(_name, _options, callback) { return callback({}); } };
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
  assertEquals(view.isBlocked, true);
  assertEquals(view.label, "Connection restored. Your changes are saved on this device. Select Sync now when you’re ready.");
});
