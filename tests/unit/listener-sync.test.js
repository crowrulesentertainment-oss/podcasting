import test from "node:test";
import assert from "node:assert/strict";
import { mergeListenerIds, buildListenerQueueRows, listenerAccountStorageKey } from "../../assets/js/listener-sync.js";

test("listener sync merges local-first membership without duplicates", () => {
  assert.deepEqual(
    mergeListenerIds(["local-a", "shared", "local-a"], [{ episode_id: "remote-b" }, { episode_id: "shared" }], ["local-a", "shared", "remote-b"]),
    ["local-a", "shared", "remote-b"]
  );
});

test("listener sync filters stale or ineligible catalog episodes", () => {
  assert.deepEqual(
    mergeListenerIds(["public", "private"], [{ episode_id: "paid" }, { episode_id: "public" }], ["public"]),
    ["public"]
  );
});

test("remote queue is reconciled by position with stable timestamp fallback", () => {
  assert.deepEqual(
    mergeListenerIds(["local"], [
      { episode_id: "later", position: 3 },
      { episode_id: "first", position: 0 },
      { episode_id: "middle", position: 1 }
    ], ["local", "first", "middle", "later"]),
    ["local", "first", "middle", "later"]
  );
});

test("queue payload derives owner from the authenticated caller and assigns contiguous positions", () => {
  assert.deepEqual(buildListenerQueueRows("user-a", ["ep-1", "ep-1", "ep-2"], "2026-12-06T00:00:00Z"), [
    { user_id: "user-a", episode_id: "ep-1", position: 0, added_at: "2026-12-06T00:00:00Z" },
    { user_id: "user-a", episode_id: "ep-2", position: 1, added_at: "2026-12-06T00:00:00Z" }
  ]);
  assert.throws(() => buildListenerQueueRows("", ["ep-1"]), /authenticated user ID/);
});

test("listener local storage is namespaced by account while anonymous storage stays compatible", () => {
  assert.equal(listenerAccountStorageKey(null), "cr.listener-studio.v1");
  assert.equal(listenerAccountStorageKey("user-a"), "cr.listener-studio.v1:user:user-a");
  assert.notEqual(listenerAccountStorageKey("user-a"), listenerAccountStorageKey("user-b"));
});
