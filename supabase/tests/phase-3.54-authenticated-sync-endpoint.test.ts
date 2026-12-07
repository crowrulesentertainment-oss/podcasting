import { assertEquals } from "jsr:@std/assert";
import { createCollectionSyncEndpoint } from "../../prototypes/collection-sync-endpoint.js";

const payload = {
  protocolVersion: 1,
  operationId: "endpoint-op-01",
  collectionId: "collection-01",
  expectedRevision: 3,
  action: "item.add",
  payload: { showId: "show-01", position: 0 },
};
const request = (body: Record<string, unknown> = payload, token: string | null = "valid-token", method = "POST") =>
  new Request("https://sync.invalid/collections", {
    method,
    headers: token ? { authorization: `Bearer ${token}`, "content-type": "application/json" } : { "content-type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });

Deno.test("verified principal, not request body, is passed to repository", async () => {
  let received: { principalId: string; request: Record<string, unknown> } | undefined;
  const handler = createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),
    verifyAccessToken: async (token: string) => ({ id: token === "valid-token" ? "verified-user-1" : "" }),
    applyOperation: async (input: { principalId: string; request: Record<string, unknown> }) => { received = input; return { status: "acknowledged", revision: 4 }; },
  });
  const response = await handler(request(payload));
  assertEquals(response.status, 200);
  if (!received) throw new Error("Repository adapter was not called");
  assertEquals(received.principalId, "verified-user-1");
  assertEquals(received.request.collectionId, payload.collectionId);
});

Deno.test("missing, malformed, and rejected bearer sessions never reach repository", async () => {
  let calls = 0;
  const handler = createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),
    verifyAccessToken: async () => { throw new Error("invalid"); },
    applyOperation: async () => { calls++; return { status: "acknowledged", revision: 1 }; },
  });
  assertEquals((await handler(request(payload, null))).status, 401);
  assertEquals((await handler(request(payload, "bad-token"))).status, 401);
  assertEquals(calls, 0);
});

Deno.test("non-POST methods are rejected", async () => {
  const handler = createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),
    verifyAccessToken: async () => ({ id: "u1" }),
    applyOperation: async () => ({ status: "acknowledged", revision: 1 }),
  });
  assertEquals((await handler(request(payload, "valid-token", "GET"))).status, 405);
});

Deno.test("invalid JSON and client-asserted owner identity are rejected before adapter", async () => {
  let calls = 0;
  const handler = createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),
    verifyAccessToken: async () => ({ id: "u1" }),
    applyOperation: async () => { calls++; return { status: "acknowledged", revision: 1 }; },
  });
  const invalidJson = new Request("https://sync.invalid", { method: "POST", headers: { authorization: "Bearer valid-token", "content-type": "application/json" }, body: "{" });
  assertEquals((await handler(invalidJson)).status, 400);
  assertEquals((await handler(request({ ...payload, ownerId: "victim" }))).status, 400);
  assertEquals(calls, 0);
});

Deno.test("conflict, hidden ownership, idempotency mismatch, and retryable statuses map safely", async () => {
  const statuses = ["conflict", "forbidden", "idempotency_mismatch", "retryable"];
  const expected = [409, 404, 409, 503];
  for (let i = 0; i < statuses.length; i++) {
    const handler = createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),
      verifyAccessToken: async () => ({ id: "u1" }),
      applyOperation: async () => statuses[i] === "conflict"
        ? { status: "conflict", current: { revision: 4, showIds: ["show-2"] } }
        : { status: statuses[i], code: "temporary", retryAfterMs: 500 },
    });
    assertEquals((await handler(request())).status, expected[i]);
  }
});

Deno.test("repository failures do not disclose internal error text", async () => {
  const handler = createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),
    verifyAccessToken: async () => ({ id: "u1" }),
    applyOperation: async () => { throw new Error("SQL secret schema details"); },
  });
  const response = await handler(request());
  assertEquals(response.status, 503);
  const body = await response.json();
  assertEquals(JSON.stringify(body).includes("SQL secret"), false);
});

Deno.test("missing trusted adapters are rejected at construction", () => {
  let threw = false;
  try { createCollectionSyncEndpoint({ allowedOrigins: ["https://sync.invalid"], consumeRateLimit: async () => ({ allowed: true }),} as never); } catch { threw = true; }
  assertEquals(threw, true);
});
