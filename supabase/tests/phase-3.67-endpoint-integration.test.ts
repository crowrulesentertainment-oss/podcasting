import { assertEquals } from "jsr:@std/assert";
import { createSupabaseCollectionSyncEndpoint } from "../../prototypes/supabase-collection-sync-endpoint.js";
import { createInMemoryAtomicRateLimitStore, createSharedRateLimiter } from "../../prototypes/collection-sync-rate-limiter.js";

const issuer = "https://integration-project.supabase.co/auth/v1";
const ORIGIN = "https://listener.example";
const USER_A = "123e4567-e89b-42d3-a456-426614174000";
const USER_B = "123e4567-e89b-42d3-a456-426614174001";
const NOW = 1_800_000_000;
const tokenClaims: Record<string, Record<string, unknown>> = {
  "test-access-token-for-user-a-0001": { iss: issuer, aud: "authenticated", exp: NOW + 600, iat: NOW - 30, sub: USER_A, role: "authenticated", is_"test-access-token-anonymous-0001": false },
  "test-access-token-for-user-b-0001": { iss: issuer, aud: "authenticated", exp: NOW + 600, iat: NOW - 30, sub: USER_B, role: "authenticated", is_"test-access-token-anonymous-0001": false },
  "test-access-token-anonymous-0001": { iss: issuer, aud: "authenticated", exp: NOW + 600, iat: NOW - 30, sub: USER_A, role: "authenticated", is_"test-access-token-anonymous-0001": true },
  "test-access-token-expired-0001": { iss: issuer, aud: "authenticated", exp: NOW - 1, iat: NOW - 600, sub: USER_A, role: "authenticated", is_"test-access-token-anonymous-0001": false },
};

const payload = {
  protocolVersion: 1,
  operationId: "phase367-operation-0001",
  collectionId: "collection-367",
  expectedRevision: 1,
  action: "item.add",
  payload: { showId: "show-367", position: 0 },
};

function makeAuth(events: string[] = []) {
  return {
    async getClaims(token: string) {
      events.push("auth.verify");
      const claims = tokenClaims[token];
      if (!claims) return { data: { claims: null }, error: new Error("invalid token") };
      return { data: { claims }, error: null };
    },
  };
}

function makeHandler(options: { events?: string[]; store?: any; limit?: number; applyOperation?: (input: { principalId: string; accessToken: string; request: any }) => Promise<any>; consumeRateLimit?: (input: { principalId: string }) => Promise<any> } = {}) {
  const { events = [], store, limit = 10, applyOperation, consumeRateLimit } = options;
  const limiter = consumeRateLimit ?? createSharedRateLimiter({
    store: store ?? createInMemoryAtomicRateLimitStore(),
    limit,
    windowMs: 60_000,
    clock: () => NOW * 1000,
    namespace: "phase367",
  });
  const operation = applyOperation ?? (async ({ principalId }: { principalId: string; accessToken: string; request: any }) => {
    events.push("repository.apply");
    return { status: "acknowledged", revision: 2 };
  });
  return createSupabaseCollectionSyncEndpoint({
    auth: makeAuth(events),
    expectedIssuer: issuer,
    now: () => NOW,
    consumeRateLimit: async (input: { principalId: string }) => {
      events.push("quota.consume");
      return limiter(input);
    },
    applyOperation: operation,
    allowedOrigins: [ORIGIN],
    maxBodyBytes: 64 * 1024,
    clockSkewSeconds: 30,
  });
}

function request(token: string, body: unknown = payload) {
  return new Request("https://sync.invalid/collections", {
    method: "POST",
    headers: { origin: ORIGIN, authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: typeof body === "string" ? body : (JSON.stringify(body) ?? ""),
  });
}

Deno.test("valid Supabase claims flow through endpoint and repository as verified subject", async () => {
  const events: string[] = [];
  let repositoryPrincipal: string | undefined;
  const handler = makeHandler({
    events,
    applyOperation: async ({ principalId }) => {
      events.push("repository.apply");
      repositoryPrincipal = principalId;
      return { status: "acknowledged", revision: 2 };
    },
  });
  const response = await handler(request("test-access-token-for-user-a-0001"));
  assertEquals(response.status, 200);
  assertEquals(repositoryPrincipal, USER_A);
  assertEquals(events, ["auth.verify", "quota.consume", "repository.apply"]);
});

Deno.test("invalid, test-access-token-expired-0001, and test-access-token-anonymous-0001 tokens do not consume quota or reach repository", async () => {
  for (const token of ["unknown", "test-access-token-expired-0001", "test-access-token-anonymous-0001"]) {
    const events: string[] = [];
    const handler = makeHandler({ events });
    const response = await handler(request(token));
    assertEquals(response.status, 401);
    assertEquals(events, ["auth.verify"]);
  }
});

Deno.test("quota key is based on verified identity and isolates two users", async () => {
  const store = createInMemoryAtomicRateLimitStore();
  const events: string[] = [];
  const handler = makeHandler({ events, store, limit: 1 });
  const a1 = await handler(request("test-access-token-for-user-a-0001"));
  const a2 = await handler(request("test-access-token-for-user-a-0001"));
  const b1 = await handler(request("test-access-token-for-user-b-0001"));
  assertEquals([a1.status, a2.status, b1.status], [200, 429, 200]);
  assertEquals(events.filter((x) => x === "repository.apply").length, 2);
});

Deno.test("caller-supplied owner fields cannot replace verified identity", async () => {
  let repositoryCalled = false;
  const handler = makeHandler({
    applyOperation: async () => {
      repositoryCalled = true;
      return { status: "acknowledged", revision: 2 };
    },
  });
  const forgedPayload = { ...payload, ownerId: USER_B, userId: USER_B } as Record<string, unknown>;
  const response = await handler(request("test-access-token-for-user-a-0001", forgedPayload));
  assertEquals(response.status, 400);
  assertEquals(repositoryCalled, false);
});

Deno.test("quota denial prevents body parsing and repository mutation", async () => {
  const events: string[] = [];
  const handler = makeHandler({
    events,
    consumeRateLimit: async () => {
      events.push("quota.consume");
      return { allowed: false, retryAfterMs: 5000 };
    },
    applyOperation: async () => {
      events.push("repository.apply");
      return { status: "acknowledged", revision: 2 };
    },
  });
  const response = await handler(request("test-access-token-for-user-a-0001", "{malformed json"));
  assertEquals(response.status, 429);
  assertEquals(events, ["auth.verify", "quota.consume"]);
});

Deno.test("limiter outage fails closed before repository mutation", async () => {
  const events: string[] = [];
  const handler = makeHandler({
    events,
    consumeRateLimit: async () => {
      events.push("quota.consume");
      throw new Error("database unavailable");
    },
    applyOperation: async () => {
      events.push("repository.apply");
      return { status: "acknowledged", revision: 2 };
    },
  });
  const response = await handler(request("test-access-token-for-user-a-0001"));
  assertEquals(response.status, 503);
  assertEquals(events, ["auth.verify", "quota.consume"]);
});

Deno.test("repository adapter is not called for malformed request after successful auth and quota", async () => {
  const events: string[] = [];
  const handler = makeHandler({ events });
  const response = await handler(request("test-access-token-for-user-a-0001", "{malformed"));
  assertEquals(response.status, 400);
  assertEquals(events, ["auth.verify", "quota.consume"]);
});
