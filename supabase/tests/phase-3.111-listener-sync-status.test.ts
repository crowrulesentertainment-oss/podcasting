import { assertEquals } from "jsr:@std/assert";
import { deriveListenerSyncView } from "../../prototypes/listener-sync-status-model.js";

Deno.test("ready state exposes explicit sync only when pending work exists", () => {
  const view = deriveListenerSyncView({ state: "ready", queue: [{ state: "pending" }, { state: "sending" }] });
  assertEquals(view.counts, { pending: 2, conflicted: 0, failed: 0 });
  assertEquals(view.canSync, true);
  assertEquals(view.isBlocked, false);
});
Deno.test("conflict and failed operations are visible and never presented as sync-ready", () => {
  const view = deriveListenerSyncView({ state: "conflict", queue: [{ state: "conflicted" }, { state: "failed" }] });
  assertEquals(view.canReview, true);
  assertEquals(view.canSync, false);
  assertEquals(view.counts, { pending: 0, conflicted: 1, failed: 1 });
});
Deno.test("offline, signed-out, recovery and account mismatch fail closed", () => {
  for (const state of ["offline", "signed-out", "recovery-required", "session-mismatch", "storage-error"]) {
    const view = deriveListenerSyncView({ state, queue: [{ state: "pending" }] });
    assertEquals(view.canSync, false);
    assertEquals(view.isBlocked, true);
  }
});
Deno.test("unknown state degrades to storage error and live announcement includes counts", () => {
  const view = deriveListenerSyncView({ state: "mystery", queue: [{ state: "failed" }] });
  assertEquals(view.state, "storage-error");
  assertEquals(view.announcement, "Local storage is unavailable — changes are not queued. 0 waiting, 0 conflicts, 1 failed.");
});
