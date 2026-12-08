import { assertEquals, assertRejects } from "jsr:@std/assert";
import { createPersistentSyncClient } from "../../prototypes/collection-sync-indexeddb.js";
import { createPlaylistSyncHandoff } from "../../prototypes/playlist-sync-handoff.js";

function fixture() {
  let saved: any = null;
  const store = { async load(ownerId: string) { if (saved?.ownerId && saved.ownerId !== ownerId) throw new Error("owner mismatch"); return saved === null ? null : structuredClone(saved); }, async save(ownerId: string, snapshot: any) { if (snapshot.ownerId !== ownerId) throw new Error("owner mismatch"); saved = structuredClone(snapshot); } };
  const locks = { async request(_name: string, _options: any, callback: (lock: any) => Promise<any>) { return callback({ name: "test-lock" }); } };
  const makeSync = () => createPersistentSyncClient({ ownerId: "owner-a", store, locks, adapter: { async applyOperation(op) { return { status: "acknowledged", operationId: op.id }; } } });
  const makeHandoff = (sync: any) => createPlaylistSyncHandoff({ ownerId: "owner-a", store, syncClient: sync, locks });
  return { store, makeSync, makeHandoff, saved: () => saved };
}
const item = (id: string, type = "episode.add") => ({ id, ownerId: "owner-a", type, payload: { episode_id: "ep-" + id }, state: "queued", playlistId: "playlist-uuid" });

Deno.test("handoff persists a playlist operation in the existing owner sync queue", async () => {
  const f = fixture(); const sync = f.makeSync(); const handoff = f.makeHandoff(sync);
  assertEquals((await handoff.enqueueDependent(item("op-1"), "owner-a")).status, "queued");
  assertEquals(f.saved().queue.length, 1); assertEquals(f.saved().queue[0].collectionId, "playlist-uuid");
});

Deno.test("replayed handoff after crash is deduplicated by operation ID", async () => {
  const f = fixture(); const first = f.makeHandoff(f.makeSync());
  await first.enqueueDependent(item("op-1"), "owner-a");
  const restartedSync = f.makeSync(); const restarted = f.makeHandoff(restartedSync);
  assertEquals((await restarted.enqueueDependent(item("op-1"), "owner-a")).status, "already-queued");
  assertEquals(f.saved().queue.length, 1);
});

Deno.test("same operation ID with a different payload is rejected", async () => {
  const f = fixture(); const handoff = f.makeHandoff(f.makeSync());
  await handoff.enqueueDependent(item("op-1"), "owner-a");
  await assertRejects(() => handoff.enqueueDependent({ ...item("op-1"), payload: { episode_id: "different" } }, "owner-a"), Error, "different payload");
});

Deno.test("acknowledged operation IDs are never re-enqueued", async () => {
  const f = fixture();
  await f.store.save("owner-a", { ownerId: "owner-a", paused: false, queue: [], acknowledged: ["op-1"], resolvedConflicts: [] });
  const handoff = f.makeHandoff(f.makeSync());
  assertEquals((await handoff.enqueueDependent(item("op-1"), "owner-a")).status, "already-acknowledged");
  assertEquals(f.saved().queue.length, 0);
});

Deno.test("dependent operations preserve caller order across handoff", async () => {
  const f = fixture(); const handoff = f.makeHandoff(f.makeSync());
  await handoff.enqueueDependent(item("op-add"), "owner-a");
  await handoff.enqueueDependent(item("op-remove", "episode.remove"), "owner-a");
  await handoff.enqueueDependent(item("op-reorder", "episode.reorder"), "owner-a");
  assertEquals(f.saved().queue.map((x: any) => x.id), ["op-add", "op-remove", "op-reorder"]);
});

Deno.test("account mismatch and unavailable lock fail closed", async () => {
  const f = fixture(); const handoff = f.makeHandoff(f.makeSync());
  await assertRejects(() => handoff.enqueueDependent(item("op-1"), "owner-b"), Error, "account mismatch");
  const noLock = createPlaylistSyncHandoff({ ownerId: "owner-a", store: f.store, syncClient: f.makeSync(), locks: null });
  await assertRejects(() => noLock.enqueueDependent(item("op-2"), "owner-a"), Error, "Web Locks are unavailable");
});