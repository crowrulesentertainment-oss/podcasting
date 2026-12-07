import { assertEquals, assertRejects, assertThrows } from "jsr:@std/assert";
import { createCollectionSyncEndpoint } from "../../prototypes/collection-sync-endpoint.js";
import {
  createInMemoryAtomicRateLimitStore,
  createSharedRateLimiter,
} from "../../prototypes/collection-sync-rate-limiter.js";

const ORIGIN = "https://listener.example";
const payload = {
  protocolVersion: 1,
  operationId: "phase362-operation-0001",
  collectionId: "collection-362",
  expectedRevision: 1,
  action: "item.add",
  payload: { showId: "show-362", position: 0 },
};

/** @param {(args: { principalId: string }) => Promise<{ allowed: boolean, retryAfterMs?: number }>} limiter
 * @param {{ count: number }} repositoryCalls
 */
function endpoint(limiter, repositoryCalls) {
  return createCollectionSyncEndpoint({
    allowedOrigins: [ORIGIN],
    verifyAccessToken: async (token: string) => ({ id: token }),
    consumeRateLimit: limiter,
    applyOperation: async () => {
      repositoryCalls.count += 1;
      return { status: "acknowledged", revision: 2 };
    },
  });
}

function post(token: string) {
  return new Request("https://sync.invalid/collections", {
    method: "POST",
    headers: {
      origin: ORIGIN,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

Deno.test("separate endpoint instances share one principal quota", async () => {
  let now = 1_000;
  const store = createInMemoryAtomicRateLimitStore();
  const limiter = createSharedRateLimiter({ store, limit: 2, windowMs: 10_000, clock: () => now });
  const calls = { count: 0 };
  const first = endpoint(limiter, calls);
  const second = endpoint(limiter, calls);

  assertEquals((await first(post("alice"))).status, 200);
  assertEquals((await second(post("alice"))).status, 200);
  const denied = await first(post("alice"));
  assertEquals(denied.status, 429);
  assertEquals((await denied.json()).retryAfterMs, 9_000);
  assertEquals(calls.count, 2);
  assertEquals(now, 1_000);
});

Deno.test("concurrent requests cannot exceed a shared fixed-window quota", async () => {
  const store = createInMemoryAtomicRateLimitStore();
  const limiter = createSharedRateLimiter({ store, limit: 7, windowMs: 60_000, clock: () => 12_345 });
  const results = await Promise.all(Array.from({ length: 40 }, () => limiter({ principalId: "alice" })));
  assertEquals(results.filter(result => result.allowed).length, 7);
  assertEquals(results.filter(result => !result.allowed).length, 33);
  assertEquals(results.filter(result => result.remaining === 0).length, 40);
});

Deno.test("rate limits are isolated by verified principal and namespace", async () => {
  const store = createInMemoryAtomicRateLimitStore();
  const alice = createSharedRateLimiter({ store, limit: 1, windowMs: 1_000, clock: () => 100 });
  const bob = createSharedRateLimiter({ store, limit: 1, windowMs: 1_000, clock: () => 100 });
  assertEquals((await alice({ principalId: "alice" })).allowed, true);
  assertEquals((await alice({ principalId: "alice" })).allowed, false);
  assertEquals((await bob({ principalId: "bob" })).allowed, true);

  const otherNamespace = createSharedRateLimiter({
    store, limit: 1, windowMs: 1_000, clock: () => 100, namespace: "other-route",
  });
  assertEquals((await otherNamespace({ principalId: "alice" })).allowed, true);
});

Deno.test("window resets at the exact boundary and retry duration counts down", async () => {
  let now = 1_500;
  const store = createInMemoryAtomicRateLimitStore();
  const limiter = createSharedRateLimiter({ store, limit: 1, windowMs: 1_000, clock: () => now });
  assertEquals((await limiter({ principalId: "alice" })).allowed, true);
  assertEquals((await limiter({ principalId: "alice" })).retryAfterMs, 500);
  now = 1_999;
  assertEquals((await limiter({ principalId: "alice" })).retryAfterMs, 1);
  now = 2_000;
  assertEquals((await limiter({ principalId: "alice" })).allowed, true);
});

Deno.test("independent handlers enforce one shared limit before repository mutation", async () => {
  const store = createInMemoryAtomicRateLimitStore();
  const limiter = createSharedRateLimiter({ store, limit: 3, windowMs: 60_000, clock: () => 50_000 });
  const calls = { count: 0 };
  const handlers = [endpoint(limiter, calls), endpoint(limiter, calls), endpoint(limiter, calls)];
  const responses = await Promise.all(
    Array.from({ length: 12 }, (_, index) => handlers[index % handlers.length](post("verified-user-1"))),
  );
  assertEquals(responses.filter(response => response.status === 200).length, 3);
  assertEquals(responses.filter(response => response.status === 429).length, 9);
  assertEquals(calls.count, 3);
});

Deno.test("pruning removes expired buckets but preserves current-window counters", async () => {
  const store = createInMemoryAtomicRateLimitStore();
  store.consume({ key: "old", now: 10, limit: 1, windowMs: 100 });
  store.consume({ key: "current", now: 110, limit: 1, windowMs: 100 });
  assertEquals(store.size(), 2);
  assertEquals(store.prune({ now: 110, windowMs: 100 }), 1);
  assertEquals(store.size(), 1);
  assertEquals(store.consume({ key: "current", now: 111, limit: 1, windowMs: 100 }).allowed, false);
});

Deno.test("capacity exhaustion fails closed rather than silently evicting active keys", async () => {
  const store = createInMemoryAtomicRateLimitStore({ maxKeys: 1 });
  const limiter = createSharedRateLimiter({ store, limit: 5, windowMs: 1_000, clock: () => 100 });
  await limiter({ principalId: "alice" });
  await assertRejects(() => limiter({ principalId: "bob" }));
  assertEquals(store.size(), 1);
});

Deno.test("invalid configuration and missing verified principal are rejected", async () => {
  const store = createInMemoryAtomicRateLimitStore();
  assertThrows(() => createInMemoryAtomicRateLimitStore({ maxKeys: 0 }));
  assertThrows(() => createSharedRateLimiter({ store, limit: 0 }));
  const limiter = createSharedRateLimiter({ store });
  await assertRejects(() => limiter({ principalId: "" }));
});

Deno.test("endpoint maps shared limiter outage to safe retryable response", async () => {
  const calls = { count: 0 };
  const handler = endpoint(async () => { throw new Error("private backend endpoint and password"); }, calls);
  const response = await handler(post("alice"));
  assertEquals(response.status, 503);
  const body = await response.text();
  assertEquals(body.includes("private backend"), false);
  assertEquals(calls.count, 0);
});
