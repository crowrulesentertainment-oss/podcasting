import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const TABLE = "podcast_documentary_festival_archive_handoffs";
const BUCKET = "crowrules-podcast-studio";
const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: HEADERS });

function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return keys.default || Deno.env.get("SUPABASE_SECRET_KEY") ||
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  } catch {
    return Deno.env.get("SUPABASE_SECRET_KEY") ||
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  }
}

function safeName(path: string): string {
  const name = String(path || "recording.bin").split("/").pop() || "recording.bin";
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
}

function equalHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}

function etag(data: any): string {
  return String(data?.eTag || data?.etag || data?.metadata?.eTag || "")
    .replaceAll('"', "");
}

function permanent(message: string, code: string) {
  return Object.assign(new Error(message), { permanent: true, code });
}

async function monitorNetwork(admin: any) {
  const routes = await admin.from("podcast_documentary_festival_camera_routes")
    .select("id,f festival_id".replace("f ", ""))
    .eq("status", "active")
    .limit(250);
  if (routes.error) return { created: 0, skipped: 0, errors: 1, message: routes.error.message };
  const routeIds = (routes.data || []).map((r: any) => r.id);
  if (!routeIds.length) return { created: 0, skipped: 0, errors: 0 };

  const endpoints = await admin.from("podcast_documentary_festival_network_connections")
    .select("festival_id,route_id,studio_id,schedule_id,side,connection_state,ice_state,last_seen_at")
    .in("route_id", routeIds)
    .limit(1000);
  if (endpoints.error) return { created: 0, skipped: 0, errors: 1, message: endpoints.error.message };

  const cutoff = Date.now() - 30_000;
  let created = 0, skipped = 0, errors = 0;
  for (const endpoint of endpoints.data || []) {
    const failed = endpoint.connection_state === "failed";
    const stale = !endpoint.last_seen_at || new Date(endpoint.last_seen_at).getTime() < cutoff;
    if ((!failed && !stale) || endpoint.connection_state === "closed") {
      skipped++;
      continue;
    }
    const title = failed
      ? "Inter-studio media route failed"
      : "Inter-studio endpoint heartbeat missing";
    const existing = await admin.from("podcast_documentary_festival_network_incidents")
      .select("id")
      .eq("festival_id", endpoint.festival_id)
      .eq("studio_id", endpoint.studio_id)
      .eq("title", title)
      .in("status", ["open", "investigating"])
      .limit(1);
    if (existing.error) {
      errors++;
      continue;
    }
    if (existing.data?.length) {
      skipped++;
      continue;
    }
    const inserted = await admin.from("podcast_documentary_festival_network_incidents").insert({
      festival_id: endpoint.festival_id,
      studio_id: endpoint.studio_id,
      schedule_id: endpoint.schedule_id,
      severity: failed ? "critical" : "warning",
      category: "connectivity",
      title,
      details: "Automatically detected by the scheduled network watchdog for the " +
        endpoint.side + " endpoint. Connection: " + endpoint.connection_state +
        "; ICE: " + (endpoint.ice_state || "unknown") +
        "; last heartbeat: " + (endpoint.last_seen_at || "never") +
        "; route: " + endpoint.route_id,
      reported_by: null,
      detected_by_worker: true,
    });
    if (inserted.error) errors++;
    else created++;
  }
  return { created, skipped, errors };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  const supplied = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!supplied) return json({ error: "Unauthorized" }, 401);

  const base = Deno.env.get("SUPABASE_URL");
  const key = secretKey();
  if (!base || !key) return json({ error: "Worker configuration unavailable" }, 500);

  const admin = createClient(base, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authRow, error: authError } = await admin
    .from("cr_documentary_archive_worker_auth")
    .select("token_hash")
    .eq("singleton", true)
    .maybeSingle();
  if (authError || !authRow?.token_hash) return json({ error: "Worker authorization unavailable" }, 503);

  const suppliedHash = await sha256(supplied);
  if (!equalHex(suppliedHash, String(authRow.token_hash))) return json({ error: "Unauthorized" }, 401);

  const now = new Date();
  const nowIso = now.toISOString();
  const workerId = crypto.randomUUID();
  const { data: candidates, error: queueError } = await admin
    .from(TABLE)
    .select("*")
    .in("status", ["awaiting_recording", "ready_for_handoff", "failed", "processing"])
    .lte("next_attempt_at", nowIso)
    .order("created_at", { ascending: true })
    .limit(25);
  if (queueError) return json({ error: "Archive queue read failed", detail: queueError.message }, 500);

  const results: Array<{ id: string; status: string; error?: string }> = [];
  let skipped = 0;

  for (const row of candidates || []) {
    if (!row.recording_id || !row.storage_bucket || !row.storage_path) {
      skipped++;
      continue;
    }
    if (row.status === "processing" &&
      row.worker_lease_until && new Date(row.worker_lease_until).getTime() > now.getTime()) {
      skipped++;
      continue;
    }
    const attempts = Number(row.attempt_count || 0);
    const maxAttempts = Math.max(1, Math.min(10, Number(row.max_attempts || 5)));
    if (attempts >= maxAttempts) {
      if (row.status === "processing") {
        await admin.from(TABLE).update({
          status: "failed",
          transfer_error: "Worker lease expired after the final permitted attempt.",
          last_error_code: "LEASE_EXHAUSTED",
          worker_lease_until: null,
          worker_id: null,
          next_attempt_at: null,
          updated_at: nowIso,
        }).eq("id", row.id).eq("status", "processing");
      }
      skipped++;
      continue;
    }

    const nextAttempt = attempts + 1;
    const leaseUntil = new Date(now.getTime() + 5 * 60_000).toISOString();
    const destination = row.archive_path ||
      ("festival-archive/" + row.festival_id + "/" + row.recording_id + "/" + safeName(row.storage_path));

    let claim = admin.from(TABLE).update({
      status: "processing",
      attempt_count: nextAttempt,
      last_attempt_at: nowIso,
      next_attempt_at: leaseUntil,
      worker_lease_until: leaseUntil,
      worker_id: workerId,
      archive_bucket: row.storage_bucket,
      archive_path: destination,
      transfer_error: null,
      last_error_code: null,
      updated_at: nowIso,
    }).eq("id", row.id).eq("status", row.status).lte("next_attempt_at", nowIso);

    const { data: claimed, error: claimError } = await claim.select("id").maybeSingle();
    if (claimError || !claimed) {
      skipped++;
      continue;
    }

    try {
      if (row.storage_bucket !== BUCKET) {
        throw permanent("Automatic archive worker only supports the private " + BUCKET + " bucket.", "UNSUPPORTED_BUCKET");
      }
      const prefix = "festival-archive/" + row.festival_id + "/" + row.recording_id + "/";
      if (!destination.startsWith(prefix) || destination.includes("..")) {
        throw permanent("Archive destination path is outside the recording's festival archive folder.", "INVALID_DESTINATION");
      }

      const storage = admin.storage.from(BUCKET);
      const exists = await storage.exists(destination);
      if (exists.error) throw new Error("Archive existence check failed: " + exists.error.message);
      if (!exists.data) {
        const copied = await storage.copy(row.storage_path, destination);
        if (copied.error) throw new Error("Storage copy failed: " + copied.error.message);
      }

      const [source, archive] = await Promise.all([
        storage.info(row.storage_path),
        storage.info(destination),
      ]);
      if (source.error) throw new Error("Source metadata verification failed: " + source.error.message);
      if (archive.error) throw new Error("Archive metadata verification failed: " + archive.error.message);

      const sourceSize = Number(source.data?.size);
      const archiveSize = Number(archive.data?.size);
      const sourceType = source.data?.mimetype || source.data?.contentType || "";
      const archiveType = archive.data?.mimetype || archive.data?.contentType || "";
      if (!Number.isFinite(sourceSize) || sourceSize <= 0 || sourceSize !== archiveSize) {
        throw new Error("Archive copy size verification failed.");
      }
      if (sourceType && archiveType && sourceType !== archiveType) {
        throw new Error("Archive copy MIME verification failed.");
      }

      const sourceTag = etag(source.data);
      const archiveTag = etag(archive.data);
      if (sourceTag && archiveTag && sourceTag !== archiveTag) {
        throw new Error("Archive copy ETag verification failed.");
      }
      const method = sourceTag && archiveTag ? "size_etag" : "size_mime";
      const completed = await admin.from(TABLE).update({
        status: "handed_off",
        archive_bucket: BUCKET,
        archive_path: destination,
        verified_size_bytes: archiveSize,
        verified_etag: archiveTag || null,
        verification_method: method,
        transferred_at: new Date().toISOString(),
        handed_off_by: null,
        handoff_note: "Server-side archive worker copied and verified this recording by " +
          method.replace("_", " + ") + ".",
        transfer_error: null,
        last_error_code: null,
        worker_lease_until: null,
        worker_id: null,
        next_attempt_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", row.id).eq("status", "processing").eq("worker_id", workerId);
      if (completed.error) throw new Error("Archive metadata update failed: " + completed.error.message);
      results.push({ id: row.id, status: "handed_off" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown archive transfer error";
      const code = (error as any)?.code || "TRANSFER_FAILED";
      const isPermanent = Boolean((error as any)?.permanent);
      const retry = !isPermanent && nextAttempt < maxAttempts;
      const backoffMinutes = Math.min(60, 2 ** Math.max(0, nextAttempt - 1));
      await admin.from(TABLE).update({
        status: "failed",
        transfer_error: message.slice(0, 1500),
        last_error_code: String(code).slice(0, 80),
        next_attempt_at: retry
          ? new Date(Date.now() + backoffMinutes * 60_000).toISOString()
          : null,
        worker_lease_until: null,
        worker_id: null,
        updated_at: new Date().toISOString(),
      }).eq("id", row.id).eq("status", "processing").eq("worker_id", workerId);
      results.push({ id: row.id, status: "failed", error: message });
    }
  }

  const network = await monitorNetwork(admin);

  return json({
    ok: true,
    network_watchdog: network,
    worker_id: workerId,
    checked: (candidates || []).length,
    processed: results.length,
    skipped,
    results,
    ran_at: new Date().toISOString(),
  });
});
