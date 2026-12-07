import { assert, assertEquals, assertThrows } from "jsr:@std/assert";

type Operation =
  | { id: string; ownerId: string; collectionId: string; expectedRevision: number; kind: "add" | "remove"; showId: string }
  | { id: string; ownerId: string; collectionId: string; expectedRevision: number; kind: "reorder"; showIds: string[] }
  | { id: string; ownerId: string; collectionId: string; expectedRevision: number; kind: "delete" };

type Collection = {
  id: string;
  ownerId: string;
  revision: number;
  showIds: string[];
  deletedAt: number | null;
};

type Result = { status: "applied" | "replayed" | "conflict" | "deleted"; revision: number };

function createServer(...collections: Collection[]) {
  const rows = new Map(collections.map((row) => [row.id, structuredClone(row)]));
  const applied = new Map<string, Result>();

  function apply(op: Operation): Result {
    const prior = applied.get(op.id);
    if (prior) return { ...prior, status: "replayed" };

    const row = rows.get(op.collectionId);
    if (!row || row.ownerId !== op.ownerId) {
      throw new Error("Collection is not owned by this account");
    }
    if (row.deletedAt !== null) return { status: "deleted", revision: row.revision };

    // Reorder is a whole-list replacement, so a stale base must be surfaced.
    // Adds/removes are set-like operations and can safely merge across revisions.
    if (op.kind === "reorder" && op.expectedRevision !== row.revision) {
      return { status: "conflict", revision: row.revision };
    }

    let changed = false;
    if (op.kind === "add" && !row.showIds.includes(op.showId)) {
      row.showIds.push(op.showId);
      changed = true;
    }
    if (op.kind === "remove" && row.showIds.includes(op.showId)) {
      row.showIds = row.showIds.filter((id) => id !== op.showId);
      changed = true;
    }
    if (op.kind === "reorder") {
      const unique = new Set(op.showIds);
      if (unique.size !== op.showIds.length || op.showIds.length !== row.showIds.length ||
        op.showIds.some((id) => !row.showIds.includes(id))) {
        return { status: "conflict", revision: row.revision };
      }
      if (op.showIds.some((id, index) => id !== row.showIds[index])) {
        row.showIds = [...op.showIds];
        changed = true;
      }
    }
    if (op.kind === "delete") {
      row.deletedAt = 1;
      changed = true;
    }
    if (changed) row.revision += 1;
    const result: Result = { status: "applied", revision: row.revision };
    applied.set(op.id, result);
    return result;
  }

  return {
    apply,
    snapshot: (id: string) => {
      const row = rows.get(id);
      return row ? structuredClone(row) : null;
    },
  };
}

function op(
  id: string,
  kind: "add" | "remove" | "reorder" | "delete",
  expectedRevision: number,
  extra: Record<string, unknown> = {},
  ownerId = "alice",
): Operation {
  return { id, ownerId, collectionId: "favorites", expectedRevision, kind, ...extra } as Operation;
}

Deno.test("two devices merge independent additions without losing either change", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 4, showIds: ["show-a"], deletedAt: null });
  const deviceA = server.snapshot("favorites")!;
  const deviceB = server.snapshot("favorites")!;
  assertEquals(server.apply(op("a-add", "add", deviceA.revision, { showId: "show-b" })).status, "applied");
  assertEquals(server.apply(op("b-add", "add", deviceB.revision, { showId: "show-c" })).status, "applied");
  assertEquals(server.snapshot("favorites")?.showIds, ["show-a", "show-b", "show-c"]);
  assertEquals(server.snapshot("favorites")?.revision, 6);
});

Deno.test("offline replay is idempotent when the same operation is retried", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 0, showIds: [], deletedAt: null });
  const queued = op("offline-add-1", "add", 0, { showId: "show-a" });
  assertEquals(server.apply(queued), { status: "applied", revision: 1 });
  assertEquals(server.apply(queued), { status: "replayed", revision: 1 });
  assertEquals(server.snapshot("favorites")?.showIds, ["show-a"]);
  assertEquals(server.snapshot("favorites")?.revision, 1);
});

Deno.test("concurrent stale reorder is surfaced as a conflict, not last-write-wins", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 2, showIds: ["a", "b", "c"], deletedAt: null });
  assertEquals(server.apply(op("remove-b", "remove", 2, { showId: "b" })).status, "applied");
  assertEquals(server.apply(op("stale-reorder", "reorder", 2, { showIds: ["c", "a"] })), { status: "conflict", revision: 3 });
  assertEquals(server.snapshot("favorites")?.showIds, ["a", "c"]);
});

Deno.test("simultaneous additions and removals remain deterministic and idempotent", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 8, showIds: ["a", "b"], deletedAt: null });
  server.apply(op("add-c", "add", 8, { showId: "c" }));
  server.apply(op("remove-a", "remove", 8, { showId: "a" }));
  server.apply(op("add-c-retry", "add", 9, { showId: "c" }));
  assertEquals(server.snapshot("favorites")?.showIds, ["b", "c"]);
  assertEquals(server.snapshot("favorites")?.revision, 10);
});

Deno.test("stale offline edits cannot resurrect a deleted collection", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 3, showIds: ["a"], deletedAt: null });
  server.apply(op("delete-collection", "delete", 3));
  assertEquals(server.apply(op("late-add", "add", 3, { showId: "offline-show" })), { status: "deleted", revision: 4 });
  assertEquals(server.snapshot("favorites")?.showIds, ["a"]);
  assert(server.snapshot("favorites")?.deletedAt !== null);
});

Deno.test("one account cannot read or mutate another account's collection", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 0, showIds: ["private-show"], deletedAt: null });
  assertThrows(() => server.apply(op("bob-add", "add", 0, { showId: "intruder" }, "bob")), Error, "not owned");
  assertEquals(server.snapshot("favorites")?.showIds, ["private-show"]);
});

Deno.test("an interrupted batch can resume from the last acknowledged operation", () => {
  const server = createServer({ id: "favorites", ownerId: "alice", revision: 0, showIds: [], deletedAt: null });
  const queue = [
    op("batch-1", "add", 0, { showId: "a" }),
    op("batch-2", "add", 1, { showId: "b" }),
    op("batch-3", "add", 2, { showId: "c" }),
  ];
  server.apply(queue[0]);
  server.apply(queue[1]);
  // Simulate a connection interruption before the client receives batch-2's acknowledgement.
  assertEquals(server.apply(queue[1]).status, "replayed");
  assertEquals(server.apply(queue[2]).status, "applied");
  assertEquals(server.snapshot("favorites")?.showIds, ["a", "b", "c"]);
  assertEquals(server.snapshot("favorites")?.revision, 3);
});
