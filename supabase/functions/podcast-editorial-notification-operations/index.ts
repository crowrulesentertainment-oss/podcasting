import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "content-type": "application/json",
  "cache-control": "no-store"
};
const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ ok: false, error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) return respond({ ok: false, error: "not_configured" }, 503);

  const contentLength = req.headers.get("content-length");
  if (contentLength && (!/^\\d+$/.test(contentLength) || Number(contentLength) > 1024)) {
    return respond({ ok: false, error: "request_too_large" }, 413);
  }
  const authHeader = req.headers.get("authorization") ?? "";
  if (authHeader.length > 8192) return respond({ ok: false, error: "request_header_too_large" }, 431);
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return respond({ ok: false, error: "unauthorized" }, 401);

  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: authData, error: authError } = await db.auth.getUser(match[1]);
  if (authError || !authData.user) return respond({ ok: false, error: "unauthorized" }, 401);

  const { data: admin, error: adminError } = await db.from("cr_admins")
    .select("user_id").eq("user_id", authData.user.id).eq("is_active", true).maybeSingle();
  if (adminError || !admin) return respond({ ok: false, error: "forbidden" }, 403);

  const { data: probe, error: probeError } = await db.from("podcast_editorial_notification_outbox")
    .select("id").limit(1);
  if (probeError) {
    if (probeError.code === "42P01" || probeError.code === "PGRST205") {
      return respond({ ok: true, availability: "migration_pending", metrics: null });
    }
    return respond({ ok: false, error: "outbox_unavailable" }, 503);
  }

  const statuses = ["queued", "processing", "sent", "failed", "suppressed"] as const;
  const counts: Record<string, number> = {};
  for (const status of statuses) {
    const { count, error } = await db.from("podcast_editorial_notification_outbox")
      .select("id", { count: "exact", head: true }).eq("status", status);
    if (error) return respond({ ok: false, error: "metrics_unavailable" }, 503);
    counts[status] = count ?? 0;
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [recent, oldestQueued, oldestProcessing, recentFailures] = await Promise.all([
    db.from("podcast_editorial_notification_outbox").select("id", { count: "exact", head: true }).gte("created_at", since),
    db.from("podcast_editorial_notification_outbox").select("created_at").eq("status", "queued").order("created_at", { ascending: true }).limit(1).maybeSingle(),
    db.from("podcast_editorial_notification_outbox").select("locked_at").eq("status", "processing").order("locked_at", { ascending: true }).limit(1).maybeSingle(),
    db.from("podcast_editorial_notification_outbox").select("id", { count: "exact", head: true }).eq("status", "failed").gte("updated_at", since)
  ]);
  if (recent.error || oldestQueued.error || oldestProcessing.error || recentFailures.error) {
    return respond({ ok: false, error: "metrics_unavailable" }, 503);
  }

  const queuedAgeSeconds = oldestQueued.data?.created_at
    ? Math.max(0, Math.floor((Date.now() - Date.parse(oldestQueued.data.created_at)) / 1000)) : null;
  const processingLeaseAgeSeconds = oldestProcessing.data?.locked_at
    ? Math.max(0, Math.floor((Date.now() - Date.parse(oldestProcessing.data.locked_at)) / 1000)) : null;

  return respond({
    ok: true,
    availability: "available",
    generated_at: new Date().toISOString(),
    window_hours: 24,
    metrics: {
      ...counts,
      created_last_24h: recent.count ?? 0,
      failed_last_24h: recentFailures.count ?? 0,
      oldest_queued_age_seconds: queuedAgeSeconds,
      oldest_processing_lease_age_seconds: processingLeaseAgeSeconds
    },
    delivery: { email: "disabled", push: "disabled", in_app: "worker_not_deployed_until_approved" }
  });
});
