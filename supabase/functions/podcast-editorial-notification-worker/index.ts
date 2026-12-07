import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" }
});
const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 25;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const workerSecret = Deno.env.get("PODCAST_EDITORIAL_WORKER_SECRET") ?? "";
  if (!url || !serviceKey || !workerSecret) return json({ ok: false, error: "worker_not_configured" }, 503);
  const supplied = req.headers.get("x-crowrules-editorial-secret") ?? "";
  let secretDiff = supplied.length ^ workerSecret.length;
  for (let i = 0; i < Math.max(supplied.length, workerSecret.length); i++) {
    secretDiff |= (supplied.charCodeAt(i) || 0) ^ (workerSecret.charCodeAt(i) || 0);
  }
  if (secretDiff !== 0) return json({ ok: false, error: "unauthorized" }, 401);

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date().toISOString();

  // Recover jobs abandoned by a terminated worker. A lease expires after 10 minutes.
  // Reprocessing is safe because the in-app notification is deduplicated by outbox ID.
  const staleBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const recovered = await db.from("podcast_editorial_notification_outbox")
    .update({ status: "queued", locked_at: null, next_attempt_at: now,
      last_error: "Recovered an expired processing lease.", updated_at: now })
    .eq("status", "processing").lt("locked_at", staleBefore);
  if (recovered.error) return json({ ok: false, error: "lease_recovery_failed" }, 500);

  const { data: jobs, error } = await db.from("podcast_editorial_notification_outbox")
    .select("id,review_id,episode_id,recipient_user_id,event_type,title,message,dedupe_key,attempts")
    .eq("status", "queued").lte("next_attempt_at", now)
    .order("created_at", { ascending: true }).limit(BATCH_SIZE);
  if (error) return json({ ok: false, error: "queue_read_failed" }, 500);

  let sent = 0, failed = 0, skipped = 0;
  for (const job of jobs ?? []) {
    const claimed = await db.from("podcast_editorial_notification_outbox")
      .update({ status: "processing", attempts: job.attempts + 1, locked_at: now, updated_at: now })
      .eq("id", job.id).eq("status", "queued").eq("attempts", job.attempts)
      .select("id").maybeSingle();
    if (claimed.error || !claimed.data) { skipped++; continue; }

    const { data: prefs, error: prefError } = await db.from("cr_creator_notification_preferences")
      .select("in_app_enabled,publishing_enabled").eq("creator_id", job.recipient_user_id).maybeSingle();
    if (prefError) {
      await retry(db, job, "preference_lookup_failed");
      failed++; continue;
    }
    if (prefs && (!prefs.in_app_enabled || !prefs.publishing_enabled)) {
      const suppressed = await db.from("podcast_editorial_notification_outbox")
        .update({ status: "suppressed", locked_at: null, last_error: "Recipient notification preference disabled.", updated_at: new Date().toISOString() })
        .eq("id", job.id).eq("status", "processing");
      if (suppressed.error) failed++; else skipped++;
      continue;
    }

    const { data: episode, error: episodeError } = await db.from("podcast_episodes")
      .select("podcast_id").eq("id", job.episode_id).maybeSingle();
    if (episodeError || !episode) {
      await retry(db, job, "episode_lookup_failed");
      failed++; continue;
    }

    const dedupe = { editorial_outbox_id: job.id, editorial_dedupe_key: job.dedupe_key,
      editorial_event_type: job.event_type };
    const existing = await db.from("podcast_creator_notifications")
      .select("id").eq("user_id", job.recipient_user_id)
      .contains("metadata", dedupe).limit(1);
    if (existing.error) {
      await retry(db, job, "dedupe_lookup_failed");
      failed++; continue;
    }
    if (!existing.data?.length) {
      const inserted = await db.from("podcast_creator_notifications").insert({
        user_id: job.recipient_user_id,
        podcast_id: episode.podcast_id,
        episode_id: job.episode_id,
        // Existing CHECK constraint accepts "publishing"; retain editorial subtype in metadata.
        notification_type: "publishing",
        title: job.title,
        message: job.message,
        action_url: null,
        metadata: dedupe
      });
      if (inserted.error) {
        await retry(db, job, "notification_insert_failed");
        failed++; continue;
      }
    }
    const completed = await db.from("podcast_editorial_notification_outbox")
      .update({ status: "sent", delivered_at: new Date().toISOString(), locked_at: null, last_error: null, updated_at: new Date().toISOString() })
      .eq("id", job.id).eq("status", "processing");
    if (completed.error) { failed++; continue; }
    sent++;
  }
  return json({ ok: true, processed: sent + failed + skipped, sent, failed, skipped });
});

async function retry(db: any, job: any, reason: string) {
  const attempts = Number(job.attempts) + 1;
  const terminal = attempts >= MAX_ATTEMPTS;
  const delaySeconds = Math.min(3600, 30 * (2 ** Math.min(attempts, 7)));
  await db.from("podcast_editorial_notification_outbox").update({
    status: terminal ? "failed" : "queued",
    next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
    locked_at: null, last_error: reason, updated_at: new Date().toISOString()
  }).eq("id", job.id).eq("status", "processing");
}
