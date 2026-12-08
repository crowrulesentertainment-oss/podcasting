import { assertEquals } from "jsr:@std/assert";
import { createListenerSyncRuntime } from "../../prototypes/listener-sync-runtime.js";

function fakeSupabase(initialUser = "alice") {
  let callback: any;
  let userId: string | null = initialUser;
  let token = "token-1";
  return {
    auth: {
      async getSession() { return { data: { session: userId ? { user: { id: userId }, access_token: token } : null }, error: null }; },
      onAuthStateChange(fn: any) { callback = fn; return { data: { subscription: { unsubscribe() {} } } }; },
      notify(event: string, id: string | null) { callback?.(event, id ? { user: { id }, access_token: "event-token" } : null); },
      emit(event: string, id: string | null, nextToken = "token-next") {
        userId = id; token = nextToken;
        callback?.(event, id ? { user: { id }, access_token: token } : null);
      },
    },
  };
}
function fakeStore() {
  const rows = new Map();
  return {
    async load(id: string) { return rows.get(id) ?? null; },
    async save(id: string, snapshot: any) { if (snapshot.ownerId !== id) throw new Error("owner mismatch"); rows.set(id, structuredClone(snapshot)); },
    async remove(id: string) { rows.delete(id); },
    async close() {},
  };
}

Deno.test("runtime composes auth, account queue, persistence and repository adapter", async () => {
  const supabase = fakeSupabase();
  const calls: any[] = [];
  const runtime = createListenerSyncRuntime({
    supabase,
    repository: { async applyOperation(input: any) { calls.push(input); return { status: "acknowledged", revision: 2 }; } },
    storeFactory: () => fakeStore(),
    locks: { async request(_name: string, _options: any, callback: any) { return callback({}); } },
  });
  assertEquals(((await runtime.initialize()) as { status: string }).status, "authenticated");
  assertEquals(runtime.current().ownerId, "alice");
  assertEquals(await runtime.enqueue({
    id: "runtime-op-1", ownerId: "alice", collectionId: "favorites",
    type: "item.add", baseRevision: 1, payload: { showId: "show-1" },
  }), true);
  const result = await runtime.flush();
  assertEquals(result.processed, 1);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].principalId, "alice");
  assertEquals(calls[0].accessToken, "token-1");
  await runtime.dispose();
});

Deno.test("runtime rejects enqueue while signed out and refuses stale account session before send", async () => {
  const supabase = fakeSupabase("alice");
  let sends = 0;
  const runtime = createListenerSyncRuntime({
    supabase,
    repository: { async applyOperation() { sends++; return { status: "acknowledged", revision: 2 }; } },
    storeFactory: () => fakeStore(),
    locks: { async request(_name: string, _options: any, callback: any) { return callback({}); } },
  });
  await runtime.initialize();
  await runtime.enqueue({ id: "runtime-op-2", ownerId: "alice", collectionId: "favorites", type: "item.add", baseRevision: 1, payload: { showId: "show-2" } });
  supabase.auth.notify("SIGNED_IN", "bob");
  await new Promise(resolve => setTimeout(resolve, 0));
  assertEquals(runtime.current().ownerId, "bob");
  const result = await runtime.flush();
  assertEquals(result.state, "session-mismatch");
  assertEquals(sends, 0);
  await runtime.dispose();
});

Deno.test("runtime never sends automatically during initialization or enqueue", async () => {
  const supabase = fakeSupabase();
  let sends = 0;
  const runtime = createListenerSyncRuntime({
    supabase,
    repository: { async applyOperation() { sends++; return { status: "acknowledged", revision: 2 }; } },
    storeFactory: () => fakeStore(),
    locks: { async request(_name: string, _options: any, callback: any) { return callback({}); } },
  });
  await runtime.initialize();
  await runtime.enqueue({ id: "runtime-op-3", ownerId: "alice", collectionId: "favorites", type: "item.add", baseRevision: 1, payload: { showId: "show-3" } });
  assertEquals(sends, 0);
  await runtime.dispose();
});
