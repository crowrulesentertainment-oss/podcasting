/**
 * Phase 3.62 deterministic shared-store rate-limit simulation.
 *
 * The store object can be shared by multiple endpoint instances in one runtime.
 * Its consume() operation is synchronous and atomic within that JavaScript
 * isolate. This is NOT a distributed or durable limiter: production must use
 * a shared atomic backend (for example, a database RPC or Redis-compatible
 * service) with equivalent semantics.
 */

export function createInMemoryAtomicRateLimitStore({ maxKeys = 10_000 } = {}) {
  if (!Number.isSafeInteger(maxKeys) || maxKeys < 1) {
    throw new TypeError("maxKeys must be a positive safe integer");
  }
  const buckets = new Map();

  return Object.freeze({
    consume({ key, now, limit, windowMs }) {
      if (typeof key !== "string" || !key || !Number.isFinite(now) ||
          !Number.isSafeInteger(limit) || limit < 1 ||
          !Number.isSafeInteger(windowMs) || windowMs < 1) {
        throw new TypeError("Invalid rate-limit consume arguments");
      }

      const windowStart = Math.floor(now / windowMs) * windowMs;
      const existing = buckets.get(key);

      if (!existing || existing.windowStart !== windowStart) {
        if (!existing && buckets.size >= maxKeys) {
          // Do not evict active buckets: fail closed rather than grant extra quota.
          throw new Error("Rate-limit store capacity reached");
        }
        const next = { windowStart, count: 1 };
        buckets.set(key, next);
        return { allowed: true, remaining: limit - 1, retryAfterMs: 0 };
      }

      if (existing.count >= limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: Math.max(0, windowStart + windowMs - now),
        };
      }

      existing.count += 1;
      return { allowed: true, remaining: limit - existing.count, retryAfterMs: 0 };
    },

    // Explicit maintenance hook for deterministic tests/controlled cleanup.
    prune({ now, windowMs }) {
      if (!Number.isFinite(now) || !Number.isSafeInteger(windowMs) || windowMs < 1) {
        throw new TypeError("Invalid prune arguments");
      }
      const currentWindowStart = Math.floor(now / windowMs) * windowMs;
      let removed = 0;
      for (const [key, bucket] of buckets) {
        if (bucket.windowStart < currentWindowStart) {
          buckets.delete(key);
          removed += 1;
        }
      }
      return removed;
    },

    size() { return buckets.size; },
  });
}

/**
 * @param {{
 *   store: { consume: (args: { key: string, now: number, limit: number, windowMs: number }) =>
 *     { allowed: boolean, remaining: number, retryAfterMs: number } },
 *   limit?: number,
 *   windowMs?: number,
 *   clock?: () => number,
 *   namespace?: string
 * }} options
 */
export function createSharedRateLimiter({
  store,
  limit = 30,
  windowMs = 60_000,
  clock = () => Date.now(),
  namespace = "collection-sync:v1",
} = {}) {
  if (!store || typeof store.consume !== "function") {
    throw new TypeError("An atomic rate-limit store is required");
  }
  if (!Number.isSafeInteger(limit) || limit < 1 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1 ||
      typeof clock !== "function" ||
      typeof namespace !== "string" || !namespace) {
    throw new TypeError("Invalid rate-limiter configuration");
  }

  return async function consumeRateLimit({ principalId }) {
    if (typeof principalId !== "string" || !principalId) {
      throw new TypeError("A verified principal ID is required");
    }
    const now = clock();
    if (!Number.isFinite(now)) throw new TypeError("Clock must return a finite timestamp");
    const result = store.consume({
      key: `${namespace}:${principalId}`,
      now,
      limit,
      windowMs,
    });
    return {
      allowed: result.allowed === true,
      remaining: result.remaining,
      retryAfterMs: result.allowed ? 0 : result.retryAfterMs,
    };
  };
}
