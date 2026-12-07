import { assert, assertEquals } from "jsr:@std/assert@1.0.14";
import { NotificationQueueSimulation } from "./helpers/notification-queue-simulation.ts";

Deno.test("two workers cannot claim the same queued job", () => {
  const queue = new NotificationQueueSimulation();
  queue.add("job-1");
  const first = queue.claim("worker-a", 1_000);
  const second = queue.claim("worker-b", 1_000);
  assert(first);
  assertEquals(first.jobId, "job-1");
  assertEquals(second, null);
  assertEquals(queue.jobs.get("job-1")?.attempts, 1);
});

Deno.test("expired lease is recovered and a new token fences the old worker", () => {
  const queue = new NotificationQueueSimulation(5, 100);
  queue.add("job-lease");
  const oldClaim = queue.claim("worker-a", 0)!;
  assertEquals(queue.recoverExpired(101), 1);
  const newClaim = queue.claim("worker-b", 101)!;
  assert(oldClaim.lockToken !== newClaim.lockToken);
  assertEquals(queue.finish(oldClaim, "success", 102), "lease_lost");
  assertEquals(queue.finish(newClaim, "success", 103), "sent");
});

Deno.test("null lease timestamp is recovered defensively", () => {
  const queue = new NotificationQueueSimulation();
  const job = queue.add("job-null");
  job.status = "processing";
  job.lockedAt = null;
  job.lockToken = "orphaned";
  assertEquals(queue.recoverExpired(500), 1);
  assertEquals(job.status, "queued");
  assertEquals(job.lockToken, null);
});

Deno.test("transient failures retry with backoff and stop at five claims", () => {
  const queue = new NotificationQueueSimulation(5);
  queue.add("job-retry", 0);
  let now = 0;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const claim = queue.claim("worker", now);
    assert(claim);
    assertEquals(claim.attempt, attempt);
    const result = queue.finish(claim, "transient_error", now);
    assertEquals(result, attempt === 5 ? "failed" : "queued");
    now = queue.jobs.get("job-retry")!.nextAttemptAt;
  }
  assertEquals(queue.jobs.get("job-retry")?.attempts, 5);
  assertEquals(queue.jobs.get("job-retry")?.status, "failed");
});

Deno.test("retry cannot be performed by a worker with a stale lease token", () => {
  const queue = new NotificationQueueSimulation(5, 10);
  queue.add("job-fence");
  const oldClaim = queue.claim("worker-a", 0)!;
  queue.recoverExpired(11);
  const newClaim = queue.claim("worker-b", 11)!;
  assertEquals(queue.finish(oldClaim, "transient_error", 12), "lease_lost");
  assertEquals(queue.jobs.get("job-fence")?.attempts, 2);
  assertEquals(queue.finish(newClaim, "success", 13), "sent");
});

Deno.test("duplicate delivery is idempotent after a reclaimed lease", () => {
  const queue = new NotificationQueueSimulation();
  const job = queue.add("job-dedupe");
  job.notificationExists = true;
  const claim = queue.claim("worker", 1)!;
  assertEquals(queue.finish(claim, "duplicate", 2), "sent");
  assertEquals(queue.delivered.size, 0);
  assertEquals(job.status, "sent");
});

Deno.test("disabled preferences suppress without creating a notification", () => {
  const queue = new NotificationQueueSimulation();
  const job = queue.add("job-disabled");
  const claim = queue.claim("worker", 1)!;
  assertEquals(queue.finish(claim, "disabled", 2), "suppressed");
  assertEquals(job.notificationExists, false);
  assertEquals(queue.delivered.size, 0);
});

Deno.test("successful delivery creates one notification and clears lease ownership", () => {
  const queue = new NotificationQueueSimulation();
  const job = queue.add("job-success");
  const claim = queue.claim("worker", 1)!;
  assertEquals(queue.finish(claim, "success", 2), "sent");
  assertEquals(queue.delivered.size, 1);
  assertEquals(job.lockToken, null);
  assertEquals(job.lockedAt, null);
});
