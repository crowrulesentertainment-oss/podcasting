import { assertEquals } from "jsr:@std/assert";
import { createInMemoryAtomicRateLimitStore, createSharedRateLimiter } from "../../prototypes/collection-sync-rate-limiter.js";
import { createInMemoryCollectionSyncRepository } from "../../prototypes/collection-sync-repository.js";
import { createSupabaseCollectionSyncEndpoint } from "../../prototypes/supabase-collection-sync-endpoint.js";
import { createSupabaseCollectionSyncRepository } from "../../prototypes/supabase-collection-sync-repository.js";

const ISSUER = "https://e2e-project.supabase.co/auth/v1";
const ORIGIN = "https://listener.example";
const NOW = 1_800_000_000;
const USER_A = "123e4567-e89b-42d3-a456-426614174000";
const USER_B = "123e4567-e89b-42d3-a456-426614174001";
const TOKEN_A = "phase369-signed-access-token-user-a";
const TOKEN_B = "phase369-signed-access-token-user-b";
const claimsByToken: Record<string, Record<string, unknown>> = {
  [TOKEN_A]: { iss: ISSUER, aud: "authenticated", exp: NOW + 600, iat: NOW - 30, sub: USER_A, role: "authenticated", is_anonymous: false },
  [TOKEN_B]: { iss: ISSUER, aud: "authenticated", exp: NOW + 600, iat: NOW - 30, sub: USER_B, role: "authenticated", is_anonymous: false },
};

function createHarness({ limit = 20 }: { limit?: number } = {}) {
  const database = createInMemoryCollectionSyncRepository({
    initialCollections: [{ id: "shared-favorites", ownerId: USER_A, revision: 1, name: "Favorites", showIds: ["show-one"] }],
  });
  const clientTokens: string[] = [];
  const operationCalls: Array<{ userId: string; operationId: string }> = [];
  const limiter = createSharedRateLimiter({
    store: createInMemoryAtomicRateLimitStore(),
    limit,
    windowMs: 60_000,
    clock: () => NOW * 1000,
    namespace: "phase369",
  });
  const repository = createSupabaseCollectionSyncRepository({
    createUserClient: async (accessToken: string) => {
      clientTokens.push(accessToken);
      return { accessToken };
    },
    invokeOperation: async ({ client, request: operation }: { client: { accessToken: string }; request: Record<string, any> }) => {
      // Simulate PostgREST deriving auth.uid() from the user JWT, never from JSON.
      const userId = claimsByToken[client.accessToken]?.sub;
      if (typeof userId !== "string") return { data: null, error: { code: "collection_unavailable" } };
      operationCalls.push({ userId, operationId: operation.operationId });
      const result = await database.applyOperation({ principalId: userId, request: operation });
      if (result.status === "acknowledged") return { data: result, error: null };
      if (result.status === "conflict") return { data: null, error: { code: "revision_conflict", current: result.current } };
      if (result.status === "not_found") return { data: null, error: { code: "collection_unavailable" } };
      if (result.status === "deleted") return { data: null, error: { code: "collection_deleted" } };
      if (result.status === "idempotency_mismatch") return { data: null, error: { code: "idempotency_mismatch" } };
      return { data: null, error: { code: "invalid_operation" } };
    },
  });
  const handler = createSupabaseCollectionSyncEndpoint({
    auth: {
      async getClaims(token: string) {
        const claims = claimsByToken[token];
        return claims ? { data: { claims }, error: null } : { data: { claims: null }, error: new Error("invalid token") };
      },
    },
    expectedIssuer: ISSUER,
    now: () => NOW,
    consumeRateLimit: limiter,
    applyOperation: (input: { principalId: string; accessToken: string; request: Record<string, any> }) =>
      repository.applyOperation({ principalId: input.principalId, accessToken: input.accessToken, request: input.request }),
    allowedOrigins: [ORIGIN],
    maxBodyBytes: 64 * 1024,
    clockSkewSeconds: 30,
  });
  return { handler, database, clientTokens, operationCalls };
}

const operation = (overrides: Record<string, unknown> = {}) => ({
  protocolVersion: 1,
  operationId: "phase369-operation-0001",
  collectionId: "shared-favorites",
  expectedRevision: 1,
  action: "item.add",
  payload: { showId: "show-two", position: 1 },
  ...overrides,
});

function send(handler: (request: Request) => Promise<Response>, token: string, body: unknown) {
  return handler(new Request("https://sync.invalid/collections", {
    method: "POST",
    headers: { origin: ORIGIN, authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
}

Deno.test("Phase 3.69 composes verified Auth, quota, user-scoped repository, and mutation", async () => {
  const h = createHarness();
  const response = await send(h.handler, TOKEN_A, operation());
  assertEquals(response.status, 200);
  assertEquals((await response.json()).revision, 2);
  assertEquals(h.database.inspectCollection("shared-favorites")?.showIds, ["show-one", "show-two"]);
  assertEquals(h.clientTokens, [TOKEN_A]);
  assertEquals(h.operationCalls, [{ userId: USER_A, operationId: "phase369-operation-0001" }]);
});

Deno.test("two-user isolation is enforced by the simulated JWT-scoped database context", async () => {
  const h = createHarness();
  const response = await send(h.handler, TOKEN_B, operation());
  assertEquals(response.status, 404);
  assertEquals(h.database.inspectCollection("shared-favorites")?.showIds, ["show-one"]);
  assertEquals(h.operationCalls, [{ userId: USER_B, operationId: "phase369-operation-0001" }]);
});

Deno.test("exact retry is idempotent across the full composed endpoint", async () => {
  const h = createHarness();
  const first = await send(h.handler, TOKEN_A, operation());
  const retry = await send(h.handler, TOKEN_A, operation());
  assertEquals([first.status, retry.status], [200, 200]);
  assertEquals(h.database.inspectCollection("shared-favorites")?.revision, 2);
  assertEquals(h.database.inspectOperationCount(), 1);
});

Deno.test("stale revision returns the current snapshot and does not mutate", async () => {
  const h = createHarness();
  await send(h.handler, TOKEN_A, operation());
  const stale = await send(h.handler, TOKEN_A, operation({ operationId: "phase369-stale-0001", expectedRevision: 1 }));
  assertEquals(stale.status, 409);
  assertEquals((await stale.json()).current.revision, 2);
  assertEquals(h.database.inspectCollection("shared-favorites")?.showIds, ["show-one", "show-two"]);
});

Deno.test("tombstones prevent subsequent writes after deletion", async () => {
  const h = createHarness();
  const deletion = operation({ operationId: "phase369-delete-0001", action: "collection.delete", payload: {} });
  assertEquals((await send(h.handler, TOKEN_A, deletion)).status, 200);
  const stale = operation({ operationId: "phase369-after-delete-0001", action: "item.add" });
  assertEquals((await send(h.handler, TOKEN_A, stale)).status, 404);
  assertEquals(h.database.inspectCollection("shared-favorites")?.deleted, true);
});

Deno.test("failed commit rolls back state and idempotency ledger before a successful retry", async () => {
  const h = createHarness();
  h.database.failNextCommit();
  const first = await send(h.handler, TOKEN_A, operation());
  assertEquals(first.status, 503);
  assertEquals(h.database.inspectCollection("shared-favorites")?.revision, 1);
  assertEquals(h.database.inspectOperationCount(), 0);
  const retry = await send(h.handler, TOKEN_A, operation());
  assertEquals(retry.status, 200);
  assertEquals(h.database.inspectCollection("shared-favorites")?.revision, 2);
  assertEquals(h.database.inspectOperationCount(), 1);
});

Deno.test("verified-user quota exhaustion blocks repository execution", async () => {
  const h = createHarness({ limit: 1 });
  const first = await send(h.handler, TOKEN_A, operation());
  const blocked = await send(h.handler, TOKEN_A, operation({ operationId: "phase369-rate-limited-0001" }));
  assertEquals([first.status, blocked.status], [200, 429]);
  assertEquals(h.operationCalls.length, 1);
  assertEquals(h.database.inspectCollection("shared-favorites")?.revision, 2);
  const otherUser = await send(h.handler, TOKEN_B, operation({ operationId: "phase369-user-b-0001" }));
  assertEquals(otherUser.status, 404);
});
