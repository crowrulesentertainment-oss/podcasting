import { assertEquals } from "jsr:@std/assert";
import { createAuthSyncOrchestrator } from "../../prototypes/listener-sync-auth-orchestrator.js";

function fakeQueue(ownerId: string, calls: any[]) {
  return {
    async restore(id: string) { calls.push(["restore", ownerId, id]); return { status: "restored" }; },
    async resume(id: string) { calls.push(["resume", ownerId, id]); },
    async signOut() { calls.push(["signOut", ownerId]); },
  };
}
function fakeAuth(session: any = null) {
  let callback: any;
  const auth = {
    async getSession() { return { data: { session }, error: null }; },
    onAuthStateChange(fn: any) { callback = fn; return { data: { subscription: { unsubscribe() {} } } }; },
    emit(event: string, next: any) { session = next; callback?.(event, next); },
  };
  return auth;
}
const session = (id: string) => ({ user: { id } });

Deno.test("initial session restores and resumes only the authenticated user's queue", async () => {
  const calls: any[] = [], auth = fakeAuth(session("alice"));
  const controller = createAuthSyncOrchestrator({ auth, createQueueForUser: async (id: string) => fakeQueue(id, calls) });
  assertEquals(((await controller.initialize()) as { status: string }).status, "authenticated");
  assertEquals(controller.current().ownerId, "alice");
  assertEquals(calls, [["restore", "alice", "alice"], ["resume", "alice", "alice"]]);
  await controller.dispose();
});

Deno.test("duplicate token refresh and signed-in events do not create or restore a second queue", async () => {
  const calls: any[] = [], auth = fakeAuth(session("alice"));
  let created = 0;
  const controller = createAuthSyncOrchestrator({ auth, createQueueForUser: async (id: string) => { created++; return fakeQueue(id, calls); } });
  await controller.initialize();
  auth.emit("TOKEN_REFRESHED", session("alice"));
  auth.emit("SIGNED_IN", session("alice"));
  await new Promise(resolve => setTimeout(resolve, 0));
  assertEquals(created, 1);
  assertEquals(calls.filter(call => call[0] === "restore").length, 1);
  await controller.dispose();
});

Deno.test("sign out pauses and persists the old account queue", async () => {
  const calls: any[] = [], auth = fakeAuth(session("alice"));
  const controller = createAuthSyncOrchestrator({ auth, createQueueForUser: async (id: string) => fakeQueue(id, calls) });
  await controller.initialize();
  auth.emit("SIGNED_OUT", null);
  await new Promise(resolve => setTimeout(resolve, 0));
  assertEquals(controller.current().authenticated, false);
  assertEquals(calls.filter(call => call[0] === "signOut"), [["signOut", "alice"]]);
  await controller.dispose();
});

Deno.test("account switch signs out old queue before restoring the next account", async () => {
  const calls: any[] = [], auth = fakeAuth(session("alice"));
  const controller = createAuthSyncOrchestrator({ auth, createQueueForUser: async (id: string) => fakeQueue(id, calls) });
  await controller.initialize();
  auth.emit("SIGNED_IN", session("bob"));
  await new Promise(resolve => setTimeout(resolve, 0));
  assertEquals(controller.current().ownerId, "bob");
  assertEquals(calls, [
    ["restore", "alice", "alice"], ["resume", "alice", "alice"],
    ["signOut", "alice"], ["restore", "bob", "bob"], ["resume", "bob", "bob"],
  ]);
  await controller.dispose();
});

Deno.test("auth event arriving during initial session lookup supersedes stale result", async () => {
  let resolveSession: any;
  const calls: any[] = [];
  const auth: any = {
    getSession: () => new Promise(resolve => { resolveSession = resolve; }),
    onAuthStateChange(fn: any) { this.callback = fn; return { data: { subscription: { unsubscribe() {} } } }; },
  };
  const controller = createAuthSyncOrchestrator({ auth, createQueueForUser: async (id: string) => fakeQueue(id, calls) });
  const initializing = controller.initialize();
  auth.callback("SIGNED_IN", session("bob"));
  resolveSession({ data: { session: session("alice") }, error: null });
  await initializing;
  await new Promise(resolve => setTimeout(resolve, 0));
  assertEquals(controller.current().ownerId, "bob");
  assertEquals(calls.some(call => call[1] === "alice"), false);
  await controller.dispose();
});

Deno.test("restoration failure does not activate or resume a queue", async () => {
  const calls: any[] = [], auth = fakeAuth(session("alice"));
  const controller = createAuthSyncOrchestrator({
    auth,
    createQueueForUser: async (id: string) => ({ ...fakeQueue(id, calls), async restore() { calls.push(["restore-failed", id]); return { status: "recovery-required" }; } }),
  });
  const result = await controller.initialize();
  assertEquals((result as { status: string }).status, "recovery-required");
  assertEquals(controller.current().authenticated, false);
  assertEquals(calls.some(call => call[0] === "resume"), false);
  await controller.dispose();
});
