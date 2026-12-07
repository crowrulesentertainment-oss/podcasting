import { assertEquals } from "jsr:@std/assert";
import { createSupabaseCollectionSyncRepository } from "../../prototypes/supabase-collection-sync-repository.js";

const USER_A = "123e4567-e89b-42d3-a456-426614174000";
const TOKEN_A = "signed-user-a-access-token";
const request = {
  protocolVersion: 1,
  operationId: "phase368-operation-0001",
  collectionId: "collection-368",
  expectedRevision: 1,
  action: "item.add",
  payload: { showId: "show-368", position: 0 },
};

function createHarness(options: { invokeOperation?: (input: { client: any; request: any }) => Promise<any>; createUserClient?: (token: string) => Promise<any> } = {}) {
  const { invokeOperation, createUserClient } = options;
  const clients: any[] = [];
  const calls: any[] = [];
  const repository = createSupabaseCollectionSyncRepository({
    createUserClient: createUserClient ?? (async (token: string) => {
      const client = { authorization: `Bearer ${token}`, marker: Symbol("per-request-client") };
      clients.push(client);
      return client;
    }),
    invokeOperation: invokeOperation ?? (async ({ client, request: operation }: { client: any; request: any }) => {
      calls.push({ client, operation });
      return { data: { status: "acknowledged", revision: 2 }, error: null };
    }),
  });
  return { repository, clients, calls };
}

Deno.test("creates a fresh user-scoped client from the verified request token", async () => {
  const h = createHarness();
  const result = await h.repository.applyOperation({ principalId: USER_A, accessToken: TOKEN_A, request });
  assertEquals(result, { status: "acknowledged", revision: 2, serverTime: null });
  assertEquals(h.clients.length, 1);
  assertEquals(h.clients[0].authorization, `Bearer ${TOKEN_A}`);
  assertEquals(h.calls[0].client, h.clients[0]);
  assertEquals(h.calls[0].operation, request);
});

Deno.test("creates a distinct scoped client for each user operation", async () => {
  const h = createHarness();
  await h.repository.applyOperation({ principalId: USER_A, accessToken: TOKEN_A, request });
  await h.repository.applyOperation({
    principalId: "123e4567-e89b-42d3-a456-426614174001",
    accessToken: "signed-user-b-access-token",
    request: { ...request, operationId: "phase368-operation-0002" },
  });
  assertEquals(h.clients.length, 2);
  assertEquals(h.clients[0] === h.clients[1], false);
  assertEquals(h.clients[0].authorization, `Bearer ${TOKEN_A}`);
  assertEquals(h.clients[1].authorization, "Bearer signed-user-b-access-token");
});

Deno.test("does not invoke database adapter when identity or token is absent", async () => {
  const h = createHarness();
  assertEquals(await h.repository.applyOperation({ principalId: "", accessToken: TOKEN_A, request }), { status: "invalid" });
  assertEquals(await h.repository.applyOperation({ principalId: USER_A, accessToken: "", request }), { status: "invalid" });
  assertEquals(h.clients.length, 0);
  assertEquals(h.calls.length, 0);
});

Deno.test("maps revision conflict without hiding the current owner-scoped snapshot", async () => {
  const current = { collectionId: request.collectionId, revision: 4, showIds: ["show-a"] };
  const h = createHarness({ invokeOperation: async () => ({ data: null, error: { code: "revision_conflict", current } }) });
  assertEquals(await h.repository.applyOperation({ principalId: USER_A, accessToken: TOKEN_A, request }), {
    status: "conflict", current, reason: "revision_mismatch",
  });
});

Deno.test("maps hidden ownership and tombstone outcomes without exposing owner details", async () => {
  for (const [code, expected] of [
    ["collection_unavailable", { status: "not_found" }],
    ["collection_deleted", { status: "deleted" }],
    ["idempotency_mismatch", { status: "idempotency_mismatch" }],
    ["invalid_operation", { status: "invalid" }],
  ]) {
    const h = createHarness({ invokeOperation: async () => ({ data: null, error: { code, message: "private detail", ownerId: USER_A } }) });
    assertEquals(await h.repository.applyOperation({ principalId: USER_A, accessToken: TOKEN_A, request }), expected);
  }
});

Deno.test("database errors, exceptions, and malformed responses fail closed as retryable", async () => {
  const cases = [
    { invokeOperation: async () => { throw new Error("connection string leaked"); } },
    { invokeOperation: async () => ({ data: null, error: { code: "XX000", message: "private SQL detail" } }) },
    { invokeOperation: async () => ({ data: { status: "acknowledged", revision: -1 }, error: null }) },
  ];
  for (const options of cases) {
    const h = createHarness(options);
    const result = await h.repository.applyOperation({ principalId: USER_A, accessToken: TOKEN_A, request });
    assertEquals(result.status, "retryable");
    assertEquals(JSON.stringify(result).includes("private"), false);
  }
});

Deno.test("requires explicit user-client and operation adapters", () => {
  let threw = false;
  try { createSupabaseCollectionSyncRepository({} as any); } catch { threw = true; }
  assertEquals(threw, true);
});
