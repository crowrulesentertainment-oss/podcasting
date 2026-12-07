import { assertEquals, assertThrows } from "jsr:@std/assert";
import { createCollectionSyncEndpoint } from "../../prototypes/collection-sync-endpoint.js";

const payload = {
  protocolVersion: 1,
  operationId: "phase361-op-0001",
  collectionId: "collection-01",
  expectedRevision: 1,
  action: "item.add",
  payload: { showId: "show-02", position: 0 },
};
const ORIGIN = "https://listener.example";
const OTHER_ORIGIN = "https://attacker.example";
const request = (body: unknown = payload, options: {
  method?: string; origin?: string; token?: string | null; contentType?: string; headers?: Record<string,string>;
} = {}) => {
  const { method = "POST", origin = ORIGIN, token = "valid-token", contentType = "application/json", headers = {} } = options;
  const requestHeaders = new Headers(headers);
  if (origin) requestHeaders.set("origin", origin);
  if (token) requestHeaders.set("authorization", `Bearer ${token}`);
  if (contentType) requestHeaders.set("content-type", contentType);
  return new Request("https://sync.invalid/collections", {
    method,
    headers: requestHeaders,
    body: method === "POST" ? typeof body === "string" ? body : JSON.stringify(body) : undefined,
  });
};
const makeHandler = (overrides: Record<string, unknown> = {}) => createCollectionSyncEndpoint({
  allowedOrigins: [ORIGIN],
  maxBodyBytes: 16 * 1024,
  verifyAccessToken: async (token: string) => ({ id: token === "valid-token" ? "user-361" : "" }),
  consumeRateLimit: async () => ({ allowed: true }),
  applyOperation: async () => ({ status: "acknowledged", revision: 2 }),
  ...overrides,
} as Parameters<typeof createCollectionSyncEndpoint>[0]);

Deno.test("CORS preflight returns exact allowlisted origin and required headers", async () => {
  const handler = makeHandler();
  const req = new Request("https://sync.invalid/collections", {
    method: "OPTIONS",
    headers: {
      origin: ORIGIN,
      "access-control-request-method": "POST",
      "access-control-request-headers": "authorization, content-type, apikey",
    },
  });
  const response = await handler(req);
  assertEquals(response.status, 204);
  assertEquals(response.headers.get("access-control-allow-origin"), ORIGIN);
  assertEquals(response.headers.get("access-control-allow-methods"), "POST, OPTIONS");
  assertEquals(response.headers.get("cache-control"), "no-store");
});

Deno.test("CORS rejects unlisted origins before auth or repository work", async () => {
  let authCalls = 0;
  let repositoryCalls = 0;
  const handler = makeHandler({
    verifyAccessToken: async () => { authCalls++; return { id: "user-361" }; },
    applyOperation: async () => { repositoryCalls++; return { status: "acknowledged", revision: 2 }; },
  });
  const response = await handler(request(payload, { origin: OTHER_ORIGIN }));
  assertEquals(response.status, 403);
  assertEquals(response.headers.get("access-control-allow-origin"), null);
  assertEquals(authCalls, 0);
  assertEquals(repositoryCalls, 0);
});

Deno.test("preflight rejects methods and headers outside the explicit allowlist", async () => {
  const handler = makeHandler();
  const badMethod = await handler(new Request("https://sync.invalid", {
    method: "OPTIONS", headers: { origin: ORIGIN, "access-control-request-method": "DELETE" },
  }));
  const badHeader = await handler(new Request("https://sync.invalid", {
    method: "OPTIONS", headers: { origin: ORIGIN, "access-control-request-method": "POST", "access-control-request-headers": "x-admin" },
  }));
  assertEquals(badMethod.status, 403);
  assertEquals(badHeader.status, 403);
});

Deno.test("actual streamed bytes are capped before JSON parsing and repository invocation", async () => {
  let repositoryCalls = 0;
  const handler = makeHandler({
    maxBodyBytes: 64,
    applyOperation: async () => { repositoryCalls++; return { status: "acknowledged", revision: 2 }; },
  });
  const response = await handler(request("x".repeat(100), { contentType: "application/json" }));
  assertEquals(response.status, 413);
  assertEquals((await response.json()).code, "body_too_large");
  assertEquals(repositoryCalls, 0);
});

Deno.test("declared oversized Content-Length is rejected before body read", async () => {
  const handler = makeHandler({ maxBodyBytes: 64 });
  const req = request(payload, { headers: { "content-length": "9999" } });
  const response = await handler(req);
  assertEquals(response.status, 413);
});

Deno.test("non-JSON media types and malformed UTF-8/JSON are rejected safely", async () => {
  const handler = makeHandler();
  assertEquals((await handler(request(payload, { contentType: "text/plain" }))).status, 415);
  assertEquals((await handler(request("{", { contentType: "application/json" }))).status, 400);
});

Deno.test("rate limiter receives verified principal before body parse and returns retry guidance", async () => {
  let repositoryCalls = 0;
  let ratePrincipal = "";
  const handler = makeHandler({
    consumeRateLimit: async ({ principalId }: { principalId: string }) => {
      ratePrincipal = principalId;
      return { allowed: false, retryAfterMs: 2500 };
    },
    applyOperation: async () => { repositoryCalls++; return { status: "acknowledged", revision: 2 }; },
  });
  const response = await handler(request(payload));
  assertEquals(ratePrincipal, "user-361");
  assertEquals(response.status, 429);
  assertEquals(response.headers.get("retry-after"), "3");
  assertEquals((await response.json()).code, "rate_limited");
  assertEquals(repositoryCalls, 0);
});

Deno.test("rate limiter outage fails closed with a generic retryable response", async () => {
  const handler = makeHandler({ consumeRateLimit: async () => { throw new Error("redis credentials leaked"); } });
  const response = await handler(request(payload));
  assertEquals(response.status, 503);
  const body = await response.text();
  assertEquals(body.includes("redis credentials"), false);
});

Deno.test("successful response includes exact CORS origin and no-store cache policy", async () => {
  const handler = makeHandler();
  const response = await handler(request(payload));
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("access-control-allow-origin"), ORIGIN);
  assertEquals(response.headers.get("cache-control"), "no-store");
  assertEquals(response.headers.get("vary"), "Origin");
});

Deno.test("endpoint requires explicit origin allowlist and a rate-limit adapter", () => {
  assertThrows(() => makeHandler({ allowedOrigins: ["*"] }));
  assertThrows(() => createCollectionSyncEndpoint({
    allowedOrigins: [ORIGIN],
    verifyAccessToken: async () => ({ id: "u" }),
    applyOperation: async () => ({ status: "acknowledged", revision: 1 }),
  } as never));
});
