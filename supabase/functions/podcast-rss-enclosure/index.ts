import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const headers = {
  "cache-control": "no-store",
  "content-type": "text/plain; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Range, If-Range",
  "access-control-expose-headers": "Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified"
};
const out = (message: string, status: number) => new Response(message, { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "GET" && req.method !== "HEAD") return out("GET or HEAD required", 405);

  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) return out("Service unavailable", 500);

  const id = new URL(req.url).searchParams.get("episode_id") || "";
  if (!uuid.test(id)) return out("Invalid episode_id", 400);

  const db = createClient(base, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: e, error } = await db.from("podcast_episodes")
    .select("id,podcast_id,status,is_published,is_active,access_level,media_asset_id")
    .eq("id", id).eq("status", "published").eq("is_published", true)
    .eq("is_active", true).eq("access_level", "free").maybeSingle();
  if (error) return out("Could not verify episode", 500);
  if (!e) return out("Episode not found", 404);

  const { data: p, error: pe } = await db.from("podcasts")
    .select("id").eq("id", e.podcast_id).eq("status", "published").maybeSingle();
  if (pe) return out("Could not verify show", 500);
  if (!p) return out("Show not found", 404);
  if (!e.media_asset_id) return out("No normalized audio enclosure", 404);

  const { data: a, error: ae } = await db.from("cr_creator_media_assets_62")
    .select("id,owner_id,asset_type,bucket_id,media_metadata")
    .eq("id", e.media_asset_id).maybeSingle();
  if (ae) return out("Could not verify media", 500);
  if (!a || a.asset_type !== "audio" || a.bucket_id !== "crowrules-podcast-studio") {
    return out("Media unavailable", 404);
  }

  const { data: manager, error: me } = await db.from("podcast_creators")
    .select("podcast_id").eq("podcast_id", e.podcast_id)
    .eq("user_id", a.owner_id).eq("can_manage", true).maybeSingle();
  if (me) return out("Could not verify ownership", 500);
  if (!manager) return out("Ownership check failed", 403);

  const transcoding = a.media_metadata?.transcoding;
  const derivative = transcoding?.derivatives?.normalized_audio;
  const prefix = a.owner_id + "/derivatives/" + a.id + "/";
  if (transcoding?.status !== "completed" || typeof derivative !== "string" || !derivative.startsWith(prefix)) {
    return out("Audio not ready", 409);
  }

  const { data: signed, error: se } = await db.storage.from(a.bucket_id).createSignedUrl(derivative, 3600);
  if (se || !signed?.signedUrl) return out("Delivery URL unavailable", 502);

  const upstreamHeaders = new Headers();
  for (const name of ["range", "if-range"]) {
    const value = req.headers.get(name);
    if (value) upstreamHeaders.set(name, value);
  }

  let audio: Response;
  try {
    audio = await fetch(signed.signedUrl, { method: req.method, headers: upstreamHeaders });
  } catch (_) {
    return out("Audio delivery failed", 502);
  }
  if (![200, 206, 416].includes(audio.status)) {
    await audio.body?.cancel();
    return out("Audio delivery failed", 502);
  }

  const responseHeaders = new Headers(headers);
  const upstreamType = (audio.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const codec = String(a.media_metadata?.transcoding?.audio_profile?.codec || "").toLowerCase();
  const codecMime: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac" };
  const normalizedType = codecMime[codec] || upstreamType;
  responseHeaders.set("content-type", normalizedType.startsWith("audio/") ? normalizedType : "audio/mpeg");
  for (const name of ["content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const value = audio.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(req.method === "HEAD" ? null : audio.body, {
    status: audio.status,
    headers: responseHeaders
  });
});