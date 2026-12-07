import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" }
});
const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 25;
const LEASE_TTL_MS = 10 * 60 * 1000;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const workerSecret = Deno.env.get("PODCAST_EDITORIAL_WORKER_SECRET") ?? "";
  if (!url || !serviceKey || workerSecret.length < 32) {
    return json({ ok: false, error: "worker_not_configured" }, 503);
  }

  const contentLength = req.headers.get("content-length");
  if (contentLength && (!/^\\d+$/.test(contentLength) || Number(contentLength) > 1024)) {
    return json({ ok: false, error: "request_too_large" }, 413);
  }
  const supplied = req.headers.get("x-crowrules-editorial-secret") ?? "";
  if (supplied.length > 4096) return json({ ok: false, error: "request_header_too_large" }, 431);
  let secretDiff = supplied.length ^ workerSecret.length;
  for (let i = 0; i < Math.max(supplied.length, workerSecret.length); i++) {
    secretDiff |= (supplied.charCodeAt(i) || 0) ^ (workerSecret.charCodeAt(i) || 0);
  }
  if (secretDiff !== 0) return json({ ok: false, error: "unauthorized" }, 401);

  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const staleBefore = new Date(now.getTime() - LEASE_TTL_MS).toISOString();

  // Recover only expired leases. A fresh lease token prevents an old worker
  // from completing or retrying a job after another worker has reclaimed it.
  const recoveredResult = await db.from("podcast_editorial_notification_outbox")
    .update({
      status: "queued",
      locked_at: null,
      lock_token: null,
      next_attempt_at: nowIso,
      last_error: "Recovered an expired processing lease.",
      updated_at: nowIso
    })
    .eq("status", "processing")
    .or(`locked_at.is.null,locked_at.lt.${staleBefore}`)
    .select("id");
  if (recoveredResult.error) {
    return json({ ok: false, error: "lease_recovery_failed" }, 500);
  }

  const { data: jobs, error: queueError } = await db
    .from("podcast_editorial_notification_outbox")
    .select("id,review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key,attempts")
    .eq("status", "queued")
    .lte("next_attempt_at", nowIso)
    .order("created_at", { ascending: true })
    .limit(BATCH_SIZE);
  if (queueError) return json({ ok: false, error: "queue_read_failed" }, 500);

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let leaseLost = 0;

  for (const job of jobs ?? []) {
    const lockToken = crypto.randomUUID();
    const claimedAt = new Date().toISOString();
    const claimed = await db.from("podcast_editorial_notification_outbox")
      .update({
        status: "processing",
        attempts: job.attempts + 1,
        locked_at: claimedAt,
        lock_token: lockToken,
        updated_at: claimedAt
      })
      .eq("id", job.id)
      .eq("status", "queued")
      .eq("attempts", job.attempts)
      .select("id,attempts")
      .maybeSingle();

    if (claimed.error || !claimed.data) {
      skipped++;
      continue;
    }
    const claimedAttempts = Number(claimed.data.attempts);

    const { data: prefs, error: prefError } = await db
      .from("cr_creator_notification_preferences")
      .select("in_app_enabled,publishing_enabled")
      .eq("creator_id", job.recipient_user_id)
      .maybeSingle();

    if (prefError) {
      const result = await retry(db, job.id, lockToken, claimedAttempts, "preference_lookup_failed");
      if (result === "lease_lost") leaseLost++;
      else failed++;
      continue;
    }

    // A missing preference row retains the existing product behavior: enabled by default.
    if (prefs && (!prefs.in_app_enabled || !prefs.publishing_enabled)) {
      const suppressed = await db.from("podcast_editorial_notification_outbox")
        .update({
          status: "suppressed",
          locked_at: null,
          lock_token: null,
          last_error: "Recipient notification preference disabled.",
          updated_at: new Date().toISOString()
        })
        .eq("id", job.id)
        .eq("status", "processing")
        .eq("lock_token", lockToken)
        .select("id")
        .maybeSingle();
      if (suppressed.error) failed++;
      else if (!suppressed.data) leaseLost++;
      else skipped++;
      continue;
    }

    const { data: episode, error: episodeError } = await db
      .from("podcast_episodes")
      .select("podcast_id")
      .eq("id", job.episode_id)
      .maybeSingle();

    if (episodeError || !episode) {
      const result = await retry(db, job.id, lockToken, claimedAttempts, "episode_lookup_failed");
      if (result === "lease_lost") leaseLost++;
      else failed++;
      continue;
    }

    const dedupe = {
      editorial_outbox_id: job.id,
      editorial_dedupe_key: job.dedupe_key,
      editorial_event_type: job.event_type
    };

    const existing = await db.from("podcast_creator_notifications")
      .select("id")
      .eq("user_id", job.recipient_user_id)
      .contains("metadata", dedupe)
      .limit(1);

    if (existing.error) {
      const result = await retry(db, job.id, lockToken, claimedAttempts, "dedupe_lookup_failed");
      if (result === "lease_lost") leaseLost++;
      else failed++;
      continue;
    }

    if (!existing.data?.length) {
      const inserted = await db.from("podcast_creator_notifications").insert({
        user_id: job.recipient_user_id,
        podcast_id: episode.podcast_id,
        episode_id: job.episode_id,
        notification_type: "publishing",
        title: job.title,
        message: job.message,
        action_url: null,
        metadata: dedupe
      });

      // The unique metadata index is the final concurrency-safe dedupe guard.
      // A duplicate-key response means another worker already inserted this event.
      if (inserted.error && inserted.error.code !== "23505") {
        const result = await retry(db, job.id, lockToken, claimedAttempts, "notification_insert_failed");
        if (result === "lease_lost") leaseLost++;
        else failed++;
        continue;
      }
    }

    const completedAt = new Date().toISOString();
    const completed = await db.from("podcast_editorial_notification_outbox")
      .update({
        status: "sent",
        delivered_at: completedAt,
        locked_at: null,
        lock_token: null,
        last_error: null,
        updated_at: completedAt
      })
      .eq("id", job.id)
      .eq("status", "processing")
      .eq("lock_token", lockToken)
      .select("id")
      .maybeSingle();

    if (completed.error) {
      failed++;
    } else if (!completed.data) {
      // A different worker owns the current lease. Do not overwrite its state.
      leaseLost++;
    } else {
      sent++;
    }
  }

  return json({
    ok: true,
    recovered: recoveredResult.data?.length ?? 0,
    selected: jobs?.length ?? 0,
    processed: sent + failed + skipped + leaseLost,
    sent,
    failed,
    skipped,
    lease_lost: leaseLost
  });
});

async function retry(
  db: any,
  jobId: string,
  lockToken: string,
  claimedAttempts: number,
  reason: string
): Promise<"queued" | "failed" | "lease_lost" | "error"> {
  const terminal = claimedAttempts >= MAX_ATTEMPTS;
  const delaySeconds = Math.min(3600, 30 * (2 ** Math.min(claimedAttempts, 7)));
  const updatedAt = new Date().toISOString();

  const { data, error } = await db.from("podcast_editorial_notification_outbox")
    .update({
      status: terminal ? "failed" : "queued",
      next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
      locked_at: null,
      lock_token: null,
      last_error: reason,
      updated_at: updatedAt
    })
    .eq("id", jobId)
    .eq("status", "processing")
    .eq("lock_token", lockToken)
    .select("id")
    .maybeSingle();

  if (error) return "error";
  if (!data) return "lease_lost";
  return terminal ? "failed" : "queued";
}
