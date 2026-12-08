import { assertEquals } from "jsr:@std/assert";
import { createQueueSupabaseAdapter } from "../../prototypes/collection-sync-supabase-bridge.js";

const OP = {
  id: "phase3119-op-001", ownerId: "alice", collectionId: "favorites",
  type: "item.add", baseRevision: 2, payload: { show_id: "show-a", position: 0 },
};
function adapter(result: any) {
  const calls: any[] = [];
  const client = createQueueSupabaseAdapter({
    repository: { async applyOperation(input: any) { calls.push(input); return result; } },
    getAccessToken: async () => "fresh-token",
  });
  return { client, calls };
}

Deno.test("decodes exact Phase 3.118 acknowledgement and preserves server operation ID", async () => {
  const h = adapter({ ok: true, outcome: "acknowledged", operationId: OP.id, revision: 3 });
  assertEquals(await h.client.applyOperation(OP, "alice"), {
    status: "acknowledged", operationId: OP.id, revision: 3, serverTime: null,
  });
  assertEquals(h.calls.length, 1);
});
Deno.test("does not acknowledge a mismatched or missing operation ID", async () => {
  for (const operationId of ["another-op", undefined]) {
    const h = adapter({ ok: true, outcome: "acknowledged", operationId, revision: 3 });
    const result = await h.client.applyOperation(OP, "alice");
    assertEquals(result.status, "retryable");
    assertEquals((result as any).reason, "invalid_acknowledgement");
  }
});
Deno.test("decodes conflict snapshot into collection sync queue shape", async () => {
  const h = adapter({
    ok: true, outcome: "conflict", revision: 5,
    shows: [{ showId: "show-a", position: 0 }, { showId: "show-b", position: 1 }],
  });
  assertEquals(await h.client.applyOperation(OP, "alice"), {
    status: "conflict",
    snapshot: { collectionId: "favorites", revision: 5, showIds: ["show-a", "show-b"] },
  });
});
Deno.test("rejects malformed conflict snapshots without losing queued work", async () => {
  const h = adapter({ ok: true, outcome: "conflict", revision: 5, shows: [{ showId: "a", position: 0 }, { showId: "a", position: 1 }] });
  assertEquals(await h.client.applyOperation(OP, "alice"), { status: "retryable", reason: "invalid_conflict_snapshot" });
});
Deno.test("maps permanent API errors to non-retryable queue failures", async () => {
  for (const code of ["UNAUTHENTICATED","FORBIDDEN","INVALID_ARGUMENT","RESOURCE_NOT_FOUND","ALREADY_EXISTS","INVALID_REFERENCE"]) {
    const h = adapter({ ok: false, error: { code, retryable: false } });
    assertEquals(await h.client.applyOperation(OP, "alice"), { status: "permanent", code: code.toLowerCase() });
  }
});
Deno.test("maps retryable API errors without exposing database details", async () => {
  for (const code of ["RETRYABLE_CONFLICT","RETRYABLE_DATABASE","RETRYABLE_BUSY","RETRYABLE_CANCELLED","INTERNAL_ERROR"]) {
    const h = adapter({ ok: false, error: { code, retryable: true, message: "secret SQL detail" } });
    assertEquals(await h.client.applyOperation(OP, "alice"), { status: "retryable", reason: code.toLowerCase() });
  }
});
Deno.test("unknown or inconsistent API envelopes fail closed as retryable", async () => {
  const cases = [
    { value: { ok: false, error: { code: "INVALID_ARGUMENT", retryable: true } }, reason: "unrecognized_api_error" },
    { value: { ok: false, error: { code: "MADE_UP", retryable: false } }, reason: "unrecognized_api_error" },
    { value: { ok: true, outcome: "unknown" }, reason: "unexpected_repository_response" },
  ];
  for (const item of cases) {
    const h = adapter(item.value);
    assertEquals(await h.client.applyOperation(OP, "alice"), { status: "retryable", reason: item.reason });
  }
});
