import { assertEquals, assertRejects } from "jsr:@std/assert";
import { createPlaylistDependencyQueue } from "../../prototypes/playlist-create-dependency-queue.js";
import { createPersistentSyncClient } from "../../prototypes/collection-sync-indexeddb.js";
import { createPlaylistSyncHandoff } from "../../prototypes/playlist-sync-handoff.js";
import { createPlaylistFullSyncIntegration } from "../../prototypes/playlist-full-sync-integration.js";

function fixture({ online = true, createResult = null, applyResult = null, handoffFailOnce = false }: { online?: boolean; createResult?: any; applyResult?: any; handoffFailOnce?: boolean } = {}) {
  let dependencySnapshot: any = null;
  let syncSnapshot: any = null;
  let currentCreateResult = createResult;
  const locks = { async request(_name: string, _options: any, callback: (lock: any) => Promise<any>) { return callback({}); } };
  const dependencyStore = {
    async load(owner: string) { if (dependencySnapshot?.ownerId && dependencySnapshot.ownerId !== owner) throw new Error("owner mismatch"); return dependencySnapshot === null ? null : structuredClone(dependencySnapshot); },
    async save(owner: string, value: any) { if (value.ownerId !== owner) throw new Error("owner mismatch"); dependencySnapshot = structuredClone(value); },
  };
  const syncStore = {
    async load(owner: string) { if (syncSnapshot?.ownerId && syncSnapshot.ownerId !== owner) throw new Error("owner mismatch"); return syncSnapshot === null ? null : structuredClone(syncSnapshot); },
    async save(owner: string, value: any) { if (value.ownerId !== owner) throw new Error("owner mismatch"); syncSnapshot = structuredClone(value); },
  };
  const sync = createPersistentSyncClient({
    ownerId: "owner-a", store: syncStore, locks,
    adapter: { async applyOperation(op: any) { return applyResult ?? { status: "acknowledged", operationId: op.id }; } },
  });
  const handoff = createPlaylistSyncHandoff({ ownerId: "owner-a", store: syncStore, syncClient: sync, locks });
  let handoffFailed = false;
  const enqueueDependent = async (item: any, owner: string) => { if (handoffFailOnce && !handoffFailed) { handoffFailed = true; throw new Error("temporary handoff lock failure"); } return handoff.enqueueDependent(item, owner); };
  const dependencies = createPlaylistDependencyQueue({
    ownerId: "owner-a", store: dependencyStore,
    createPlaylist: async ({ operationId }: any) => currentCreateResult ?? ({ status: "acknowledged", operationId, playlistId: "server-playlist-uuid" }),
    enqueueDependent,
  });
  const integration = createPlaylistFullSyncIntegration({ ownerId: "owner-a", dependencyQueue: dependencies, syncClient: sync, handoff, isOnline: () => online });
  return { integration, sync, dependencySnapshot: () => dependencySnapshot, syncSnapshot: () => syncSnapshot, setCreateResult: (value: any) => currentCreateResult = value };
}
Deno.test("full flow persists create intent, waits for canonical ID, hands off episode op, then explicitly syncs", async () => {
  const f = fixture();
  assertEquals((await f.integration.restore("owner-a")).state, "restored");
  await f.integration.createPlaylist("owner-a", { operationId: "create-1", payload: { name: "Road trip" } });
  await f.integration.queueEpisodeOperation("owner-a", { id: "add-1", type: "episode.add", payload: { episode_id: "episode-1" } });
  assertEquals(f.integration.inspect().sync.queue.length, 0);
  const result = await f.integration.syncNow("owner-a");
  assertEquals(result.state, "sync-finished");
  assertEquals(f.syncSnapshot().acknowledged, ["add-1"]);
  assertEquals(f.dependencySnapshot().creation.playlistId, "server-playlist-uuid");
});
Deno.test("offline state prevents create and episode sends until explicit online sync", async () => {
  const f = fixture({ online: false });
  await f.integration.restore("owner-a");
  await f.integration.createPlaylist("owner-a", { operationId: "create-1", payload: { name: "Offline" } });
  await f.integration.queueEpisodeOperation("owner-a", { id: "add-1", type: "episode.add", payload: { episode_id: "ep-1" } });
  assertEquals((await f.integration.syncNow("owner-a")).state, "offline");
  assertEquals(f.dependencySnapshot().creation.state, "pending");
  assertEquals(f.syncSnapshot(), null);
});
Deno.test("ambiguous creation retry retains original operation ID and dependents stay blocked", async () => {
  let attempts = 0;
  const f = fixture({ createResult: null });
  // Replace only the server adapter behavior through a purpose-built dependency coordinator.
  const dependencyStore = { async load() { return f.dependencySnapshot(); }, async save(_owner: string, value: any) { (f as any)._snapshot = value; } };
  const queue = createPlaylistDependencyQueue({ ownerId: "owner-a", store: dependencyStore,
    createPlaylist: async ({ operationId }: any) => { attempts++; return attempts === 1 ? { status: "retryable" } : { status: "acknowledged", operationId, playlistId: "canonical-id" }; },
    enqueueDependent: async () => ({ status: "queued" }) });
  await queue.restore("owner-a"); await queue.createIntent("owner-a", { operationId: "stable-create", payload: { name: "Retry" } });
  await queue.addDependent("owner-a", { id: "dependent", type: "episode.add", payload: { episode_id: "ep" } });
  assertEquals((await queue.syncCreation("owner-a")).state, "retryable");
  assertEquals((await queue.syncCreation("owner-a")).state, "acknowledged");
  assertEquals(queue.inspect().creation.operationId, "stable-create");
  assertEquals(queue.inspect().dependents[0].playlistId, "canonical-id");
});
Deno.test("account mismatch fails closed before queue work", async () => {
  const f = fixture();
  await assertRejects(() => f.integration.restore("owner-b"), Error, "account mismatch");
});
Deno.test("permanent create failure does not release dependent operations", async () => {
  const f = fixture({ createResult: { status: "permanent", code: "rejected" } });
  await f.integration.restore("owner-a");
  await f.integration.createPlaylist("owner-a", { operationId: "create-1", payload: { name: "Blocked" } });
  await f.integration.queueEpisodeOperation("owner-a", { id: "add-1", type: "episode.add", payload: { episode_id: "ep-1" } });
  assertEquals((await f.integration.syncNow("owner-a")).state, "creation-blocked");
  assertEquals(f.integration.inspect().sync.queue.length, 0);
  assertEquals(f.integration.inspect().dependencies.dependents[0].state, "blocked");
});

Deno.test("integration exposes explicit retry after permanent playlist creation failure", async () => {
  const f = fixture({ createResult: { status: "permanent", code: "rejected" } });
  await f.integration.restore("owner-a");
  await f.integration.createPlaylist("owner-a", { operationId: "create-retry", payload: { name: "Recover me" } });
  await f.integration.queueEpisodeOperation("owner-a", { id: "episode-retry", type: "episode.add", payload: { episode_id: "ep-retry" } });
  assertEquals((await f.integration.syncNow("owner-a")).state, "creation-blocked");
  f.setCreateResult(null);
  assertEquals((await f.integration.retryPlaylistCreation("owner-a")).state, "retry-ready");
  assertEquals((await f.integration.syncNow("owner-a")).state, "sync-finished");
  assertEquals(f.syncSnapshot().acknowledged, ["episode-retry"]);
});

Deno.test("explicit sync recovers a handoff interrupted after playlist creation acknowledgement", async () => {
  const f = fixture({ handoffFailOnce: true });
  await f.integration.restore("owner-a");
  await f.integration.createPlaylist("owner-a", { operationId: "create-handoff", payload: { name: "Handoff recovery" } });
  await f.integration.queueEpisodeOperation("owner-a", { id: "handoff-episode", type: "episode.add", payload: { episode_id: "ep-handoff" } });
  await assertRejects(() => f.integration.syncNow("owner-a"), Error, "temporary handoff lock failure");
  assertEquals(f.dependencySnapshot().creation.state, "acknowledged");
  assertEquals(f.dependencySnapshot().dependents[0].enqueued, undefined);
  const recovered = await f.integration.syncNow("owner-a");
  assertEquals(recovered.state, "sync-finished");
  assertEquals(f.syncSnapshot().acknowledged, ["handoff-episode"]);
});
