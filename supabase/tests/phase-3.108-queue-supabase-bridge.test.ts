import { assertEquals } from "jsr:@std/assert";
import { createQueueSupabaseAdapter } from "../../prototypes/collection-sync-supabase-bridge.js";

const OP = {
  id: "phase3108-operation-0001",
  ownerId: "alice",
  collectionId: "favorites",
  type: "item.add",
  baseRevision: 3,
  payload: { showId: "show-1", position: 0 },
};

function harness(repositoryResult: any = { status: "acknowledged", revision: 4 }, overrides: any = {}) {
  const calls: any[] = [];
  const repository = overrides.repository ?? {
    async applyOperation(input: any) { calls.push(input); return repositoryResult; },
  };
  const adapter = createQueueSupabaseAdapter({
    repository,
    getAccessToken: overrides.getAccessToken ?? (async ({ ownerId }: any) => ownerId === "alice" ? "alice-current-token" : null),
  });
  return { adapter, calls };
}

Deno.test("maps queue operation and binds exact acknowledgement to submitted operation ID", async () => {
  const h = harness({ status: "acknowledged", revision: 4, serverTime: "2026-12-07T00:00:00Z" });
  assertEquals(await h.adapter.applyOperation(OP, "alice"), {
    status: "acknowledged", operationId: OP.id, revision: 4, serverTime: "2026-12-07T00:00:00Z",
  });
  assertEquals(h.calls.length, 1);
  assertEquals(h.calls[0], {
    principalId: "alice",
    accessToken: "alice-current-token",
    request: {
      protocolVersion: 1, operationId: OP.id, collectionId: "favorites",
      expectedRevision: 3, action: "item.add", payload: { showId: "show-1", position: 0 },
    },
  });
});

Deno.test("rejects cross-account operations before token or repository access", async () => {
  let tokenCalls = 0;
  const h = harness(undefined, { getAccessToken: async () => { tokenCalls++; return "token"; } });
  assertEquals(await h.adapter.applyOperation(OP, "bob"), { status: "permanent", code: "account_mismatch" });
  assertEquals(tokenCalls, 0);
  assertEquals(h.calls.length, 0);
});

Deno.test("maps current server snapshot into the queue conflict contract", async () => {
  const current = { collectionId: "favorites", revision: 7, showIds: ["show-a"] };
  const h = harness({ status: "conflict", current });
  assertEquals(await h.adapter.applyOperation(OP, "alice"), { status: "conflict", snapshot: current });
});

Deno.test("maps permanent repository outcomes without leaking database details", async () => {
  for (const status of ["not_found", "deleted", "idempotency_mismatch", "invalid"]) {
    const h = harness({ status, message: "private SQL detail" });
    assertEquals(await h.adapter.applyOperation(OP, "alice"), { status: "permanent", code: status });
  }
});

Deno.test("session, repository and malformed response failures are retryable", async () => {
  const noSession = harness(undefined, { getAccessToken: async () => null });
  assertEquals(await noSession.adapter.applyOperation(OP, "alice"), { status: "retryable", reason: "session_unavailable" });
  const throws = harness(undefined, { repository: { async applyOperation() { throw new Error("secret"); } } });
  assertEquals(await throws.adapter.applyOperation(OP, "alice"), { status: "retryable", reason: "repository_unavailable" });
  const malformed = harness({ status: "acknowledged", revision: -1 });
  assertEquals(await malformed.adapter.applyOperation(OP, "alice"), { status: "retryable", reason: "invalid_acknowledgement" });
});

Deno.test("invalid queue operation is rejected before token acquisition", async () => {
  let tokenCalls = 0;
  const h = harness(undefined, { getAccessToken: async () => { tokenCalls++; return "token"; } });
  assertEquals(await h.adapter.applyOperation({ ...OP, type: "drop-table" }, "alice"), {
    status: "permanent", code: "invalid_operation",
  });
  assertEquals(tokenCalls, 0);
});

import { createSyncClient } from "../../prototypes/collection-sync-client.js";

Deno.test("permanent adapter outcomes are retained as failed and are not retried automatically", async () => {
  let calls = 0;
  const client = createSyncClient({
    ownerId: "alice",
    adapter: { async applyOperation() { calls++; return { status: "permanent", code: "deleted" }; } },
  });
  client.enqueue({ ...OP, id: "phase3108-permanent-0001" });
  const result = await client.flush("alice");
  assertEquals(result.pending, 1);
  assertEquals(client.inspect().queue[0].state, "failed");
  assertEquals(client.inspect().queue[0].lastError, "deleted");
  await client.flush("alice");
  assertEquals(calls, 1);
});
