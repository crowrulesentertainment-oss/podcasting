import { assertEquals, assertThrows } from "jsr:@std/assert";
import { buildSyncResponse, SYNC_PROTOCOL_VERSION, validateSyncRequest } from "../../prototypes/collection-sync-api-contract.js";

const valid = {
  protocolVersion: SYNC_PROTOCOL_VERSION,
  operationId: "operation-0001",
  collectionId: "collection-01",
  expectedRevision: 4,
  action: "item.add",
  payload: { showId: "show-01", position: 2 },
};

Deno.test("valid operation has a transport-neutral contract", () => {
  assertEquals(validateSyncRequest(valid), { valid: true, errors: [] });
});

Deno.test("client-supplied identity is rejected at request root and payload", () => {
  assertEquals(validateSyncRequest({ ...valid, ownerId: "victim" }).valid, false);
  assertEquals(validateSyncRequest({ ...valid, payload: { showId: "x", user_id: "victim" } }).valid, false);
});

Deno.test("unsupported protocol, action, and negative revision are rejected", () => {
  const result = validateSyncRequest({ ...valid, protocolVersion: 99, action: "admin.delete", expectedRevision: -1 });
  assertEquals(result.valid, false);
  assertEquals(result.errors.length, 3);
});

Deno.test("oversized payload and malformed operation identifiers are rejected", () => {
  assertEquals(validateSyncRequest({ ...valid, operationId: "x" }).valid, false);
  assertEquals(validateSyncRequest({ ...valid, payload: { content: "a".repeat(65537) } }).valid, false);
});

Deno.test("acknowledgement echoes operation identity and next revision", () => {
  assertEquals(buildSyncResponse("acknowledged", { operationId: valid.operationId, revision: 5 }), {
    protocolVersion: 1, status: "acknowledged", operationId: "operation-0001", revision: 5, serverTime: null,
  });
});

Deno.test("conflict carries authoritative current snapshot for review", () => {
  const current = { revision: 8, showIds: ["a", "c"] };
  const response = buildSyncResponse("conflict", { current });
  current.showIds.push("mutated");
  assertEquals(response.current.showIds, ["a", "c"]);
});

Deno.test("rejection codes are explicit and retry delay is bounded by schema", () => {
  assertEquals(buildSyncResponse("rejected", { code: "forbidden" }).code, "forbidden");
  assertEquals(buildSyncResponse("retryable", { retryAfterMs: 2500 }).retryAfterMs, 2500);
  assertEquals(buildSyncResponse("retryable", { retryAfterMs: -1 }).retryAfterMs, null);
  assertThrows(() => buildSyncResponse("rejected", { code: "unknown" }), Error, "recognized code");
});
