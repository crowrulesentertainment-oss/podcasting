import { assert, assertStringIncludes, assertNotMatch } from "jsr:@std/assert@1.0.14";

const migration = Deno.readTextFileSync(
  new URL("../migrations/20261207000100_podcast_editorial_notification_outbox.sql", import.meta.url),
);
const worker = Deno.readTextFileSync(
  new URL("../functions/podcast-editorial-notification-worker/index.ts", import.meta.url),
);

Deno.test("outbox migration uses separate INSERT and targeted UPDATE triggers", () => {
  assertStringIncludes(migration, "after insert on public.podcast_episode_editorial_reviews");
  assertStringIncludes(migration, "after update of reviewer_id,status,submitted_version");
  assertNotMatch(migration, /after insert or update of/i);
});

Deno.test("outbox is server-only and trigger function is not directly executable by API roles", () => {
  assertStringIncludes(migration, "enable row level security");
  assertStringIncludes(migration, "revoke all on public.podcast_editorial_notification_outbox from anon, authenticated");
  assertStringIncludes(migration, "grant select,insert,update,delete on public.podcast_editorial_notification_outbox to service_role");
  assertStringIncludes(migration, "revoke all on function public.podcast_editorial_notification_enqueue() from public, anon, authenticated");
});

Deno.test("trigger covers assignment, resubmission, and submitter decisions", () => {
  for (const event of ["review_assigned", "review_submitted", "revision_requested", "review_approved", "review_rejected"]) {
    assertStringIncludes(migration, event);
  }
  assertStringIncludes(migration, "new.submitted_version is distinct from old.submitted_version");
  assertStringIncludes(migration, "new.status is distinct from old.status");
});

Deno.test("worker rejects wrong methods and missing/incorrect shared secrets", () => {
  assertStringIncludes(worker, 'req.method !== "POST"');
  assertStringIncludes(worker, "PODCAST_EDITORIAL_WORKER_SECRET");
  assertStringIncludes(worker, "x-crowrules-editorial-secret");
  assertStringIncludes(worker, 'error: "unauthorized"');
});

Deno.test("worker claims jobs with compare-and-set status and attempt count", () => {
  assertStringIncludes(worker, '.eq("status", "queued")');
  assertStringIncludes(worker, '.eq("attempts", job.attempts)');
  assertStringIncludes(worker, '.eq("id", job.id)');
  assertStringIncludes(worker, '.eq("status", "processing")');
});

Deno.test("worker recovers expired leases and caps retries", () => {
  assertStringIncludes(worker, "staleBefore");
  assertStringIncludes(worker, '.or(`locked_at.is.null,locked_at.lt.${staleBefore}`)');
  assertStringIncludes(worker, "MAX_ATTEMPTS = 5");
  assertStringIncludes(worker, 'status: terminal ? "failed" : "queued"');
});

Deno.test("worker deduplicates by outbox ID and uses the live notification type contract", () => {
  assertStringIncludes(worker, "editorial_outbox_id: job.id");
  assertStringIncludes(worker, '.contains("metadata", dedupe)');
  assertStringIncludes(worker, 'notification_type: "publishing"');
  assertStringIncludes(worker, "podcast_id: episode.podcast_id");
  assert(worker.includes("action_url: null"));
});


Deno.test("worker uses per-claim lease tokens for completion, suppression, and retry", () => {
  assertStringIncludes(worker, "lock_token: lockToken");
  assertStringIncludes(worker, '.eq("lock_token", lockToken)');
  assertStringIncludes(worker, 'lease_lost: leaseLost');
  assertStringIncludes(worker, "LEASE_TTL_MS");
});

Deno.test("expired lease recovery clears old ownership and handles null lease timestamps", () => {
  assertStringIncludes(worker, "lock_token: null");
  assertStringIncludes(worker, '.or(`locked_at.is.null,locked_at.lt.${staleBefore}`)');
});

Deno.test("attempt count comes from the successful claim and controls terminal retry", () => {
  assertStringIncludes(worker, "const claimedAttempts = Number(claimed.data.attempts)");
  assertStringIncludes(worker, "claimedAttempts >= MAX_ATTEMPTS");
  assertNotMatch(worker, /Number\(job\.attempts\)\s*\+\s*1/);
});

Deno.test("notification deduplication has a database-enforced unique guard", () => {
  assertStringIncludes(migration, "podcast_creator_notifications_editorial_outbox_uidx");
  assertStringIncludes(migration, "metadata->>'editorial_outbox_id'");
  assertStringIncludes(worker, 'inserted.error.code !== "23505"');
});


const operations = Deno.readTextFileSync(
  new URL("../functions/podcast-editorial-notification-operations/index.ts", import.meta.url),
);

Deno.test("operations endpoint requires an authenticated user and active administrator record", () => {
  assertStringIncludes(operations, 'req.method !== "POST"');
  assertStringIncludes(operations, 'req.headers.get("authorization")');
  assertStringIncludes(operations, 'db.auth.getUser(match[1])');
  assertStringIncludes(operations, '.from("cr_admins")');
  assertStringIncludes(operations, '.eq("is_active", true)');
  assertStringIncludes(operations, 'error: "forbidden"');
});

Deno.test("operations endpoint returns aggregate counts only and never reads recipient content", () => {
  for (const status of ["queued", "processing", "sent", "failed", "suppressed"]) {
    assertStringIncludes(operations, status);
  }
  assertStringIncludes(operations, 'select("id", { count: "exact", head: true })');
  assertNotMatch(operations, /select\(["']recipient_user_id|select\(["']message|select\(["']title|select\(["']last_error/);
  assertStringIncludes(operations, 'availability: "migration_pending"');
});
