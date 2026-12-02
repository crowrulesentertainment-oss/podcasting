import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publishable = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !secret) return json({ error: "Playback service is not configured" }, 500);

  const body = await req.json().catch(() => ({}));
  const episodeId = String(body.episode_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(episodeId)) return json({ error: "Valid episode_id required" }, 400);

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: episode, error: episodeError } = await admin
    .from("podcast_episodes")
    .select("id,podcast_id,title,status,access_level,audio_url,media_asset_id")
    .eq("id", episodeId)
    .eq("status", "published")
    .eq("is_published", true)
    .maybeSingle();
  if (episodeError) return json({ error: "Could not verify episode publication" }, 500);
  if (!episode) return json({ error: "Episode is not available" }, 404);

  const { data: podcast, error: podcastError } = await admin
    .from("podcasts")
    .select("id,status")
    .eq("id", episode.podcast_id)
    .eq("status", "published")
    .maybeSingle();
  if (podcastError) return json({ error: "Could not verify show publication" }, 500);
  if (!podcast) return json({ error: "Show is not available" }, 404);

  if (episode.access_level && episode.access_level !== "free") {
    return json({ error: "This episode requires a membership entitlement that is not yet connected to playback." }, 403);
  }

  if (!episode.media_asset_id) {
    if (!episode.audio_url) return json({ error: "No playable audio is attached to this episode" }, 404);
    return json({ url: episode.audio_url, source: "public", expires_in: null });
  }

  // Private derivatives require a real Supabase user session. Public episodes
  // with public audio URLs remain available without requiring an account.
  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !publishable) return json({ error: "Sign in to listen to this private episode." }, 401);
  const userClient = createClient(url, publishable, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData?.user?.id) return json({ error: "Your listening session is invalid or expired." }, 401);

  const { data: asset, error: assetError } = await admin
    .from("cr_creator_media_assets_62")
    .select("id,owner_id,asset_type,bucket_id,media_metadata")
    .eq("id", episode.media_asset_id)
    .maybeSingle();
  if (assetError) return json({ error: "Could not verify episode media" }, 500);
  if (!asset || asset.asset_type !== "audio" || asset.bucket_id !== "crowrules-podcast-studio") {
    return json({ error: "Episode media is unavailable" }, 404);
  }
  const { data: manager, error: managerError } = await admin
    .from("podcast_creators")
    .select("podcast_id")
    .eq("podcast_id", episode.podcast_id)
    .eq("user_id", asset.owner_id)
    .eq("can_manage", true)
    .maybeSingle();
  if (managerError) return json({ error: "Could not verify media ownership" }, 500);
  if (!manager) return json({ error: "Episode media is not owned by a manager of this show" }, 403);
  const transcoding = asset.media_metadata?.transcoding;
  const derivative = transcoding?.derivatives?.normalized_audio;
  if (transcoding?.status !== "completed" || typeof derivative !== "string" ||
      !derivative.startsWith(asset.owner_id + "/derivatives/" + asset.id + "/")) {
    return json({ error: "Episode audio is still processing or unavailable" }, 409);
  }

  const expiresIn = 3600;
  const { data: signed, error: signError } = await admin.storage
    .from(asset.bucket_id)
    .createSignedUrl(derivative, expiresIn);
  if (signError || !signed?.signedUrl) {
    console.error("Signed playback URL generation failed", signError?.message);
    return json({ error: "Could not create a secure playback link" }, 502);
  }
  return json({ url: signed.signedUrl, source: "private_derivative", expires_in: expiresIn, episode_id: episode.id });
});
