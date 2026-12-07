import { assertEquals, assertThrows } from "jsr:@std/assert";
import { beginReview, cancelReview, resolveReview, restoreAsNewCollection } from "../../prototypes/collection-conflict-review.js";

const conflict = {
  type: "membership",
  deviceA: { id: "favorites", ownerId: "alice", revision: 3, showIds: ["a", "b"] },
  deviceB: { id: "favorites", ownerId: "alice", revision: 4, showIds: ["a", "c"] },
};

Deno.test("explicit device choice returns a copy and leaves both candidates intact", () => {
  const review = beginReview(conflict);
  const result = resolveReview(review, "device-a");
  assertEquals(result.collection.showIds, ["a", "b"]);
  assertEquals(conflict.deviceA.showIds, ["a", "b"]);
  assertEquals(conflict.deviceB.showIds, ["a", "c"]);
  assertEquals(result.alternativesPreserved, true);
});

Deno.test("keep both merges membership without duplicate show IDs", () => {
  const result = resolveReview(beginReview(conflict), "keep-both");
  assertEquals(result.collection.showIds, ["a", "b", "c"]);
});

Deno.test("cancel retains both candidate versions unchanged", () => {
  const result = cancelReview(beginReview(conflict));
  assertEquals(result.status, "cancelled");
  assertEquals(result.deviceA.showIds, ["a", "b"]);
  assertEquals(result.deviceB.showIds, ["a", "c"]);
});

Deno.test("cross-account snapshots cannot enter the same review", () => {
  const other = { ...conflict, deviceB: { ...conflict.deviceB, ownerId: "bob" } };
  assertThrows(() => beginReview(other), Error, "different accounts");
});

Deno.test("restore creates a fresh active collection identity", () => {
  const restored = restoreAsNewCollection({ id: "old", revision: 8, deletedAt: 123, showIds: ["a"] }, "new");
  assertEquals(restored.id, "new");
  assertEquals(restored.restoredFrom, "old");
  assertEquals(restored.revision, 0);
  assertEquals(restored.deletedAt, null);
});

Deno.test("restore refuses to reuse the deleted collection ID", () => {
  assertThrows(() => restoreAsNewCollection({ id: "old" }, "old"), Error, "new collection ID");
});

Deno.test("stale reorder conflict cannot be silently resolved by a generic merge choice", () => {
  const reorder = { ...conflict, type: "reorder" };
  assertThrows(() => resolveReview(beginReview(reorder), "keep-both"), Error, "not available");
});
