import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const cors = {
  "Access-Control-Allow-Origin": "https://crowrulesentertainment-oss.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: cors });

async function sha1(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST required." });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const authorization = req.headers.get("Authorization") || "";
  if (!url || !anonKey || !authorization.startsWith("Bearer ")) {
    return reply(401, { error: "Sign in to submit a directory listing." });
  }

  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await client.auth.getUser();
  const user = authData?.user;
  if (authError || !user) return reply(401, { error: "Your session could not be verified. Sign in again." });

  let body: { podcast_id?: string; confirm?: boolean };
  try { body = await req.json(); } catch { return reply(400, { error: "A valid JSON body is required." }); }
  if (!body.podcast_id || body.confirm !== true) {
    return reply(400, { error: "A show ID and explicit final submission confirmation are required." });
  }

  const { data: show, error: showError } = await client
    .from("podcasts").select("id,title,slug,rss_url,status").eq("id", body.podcast_id).maybeSingle();
  if (showError || !show) return reply(404, { error: "Show not found or you do not have permission to manage it." });
  if (show.status !== "published") {
    return reply(409, { error: "Publish the show before submitting its RSS feed." });
  }
  const feedUrl = String(show.rss_url || (show.slug
    ? url.replace(/\/$/, "") + "/functions/v1/podcast-rss-feed?show=" + encodeURIComponent(show.slug)
    : "")).trim();
  let parsedFeedUrl: URL;
  try { parsedFeedUrl = new URL(feedUrl); }
  catch { return reply(409, { error: "This show does not have a valid public RSS feed URL yet." }); }
  if (parsedFeedUrl.protocol !== "https:") {
    return reply(409, { error: "The podcast directory feed must use HTTPS." });
  }

  const { data: settings, error: settingsError } = await client
    .from("podcast_distribution_settings")
    .select("distribution_enabled,selected_directories,consented_at,consented_by,consent_version,revoked_at")
    .eq("podcast_id", show.id).maybeSingle();
  if (settingsError || !settings?.distribution_enabled ||
      !Array.isArray(settings.selected_directories) ||
      !settings.selected_directories.includes("podcast_index") ||
      !settings.consented_at || settings.consented_by !== user.id ||
      settings.revoked_at || settings.consent_version !== "2026-12-14-v1") {
    return reply(403, { error: "This creator has not explicitly authorized Podcast Index for this show." });
  }

  const apiKey = Deno.env.get("PODCAST_INDEX_API_KEY")?.trim();
  const apiSecret = Deno.env.get("PODCAST_INDEX_API_SECRET")?.trim();
  if (!apiKey || !apiSecret) {
    return reply(503, {
      code: "podcast_index_credentials_missing",
      error: "Podcast Index write credentials are not configured on the CrowRules server. No submission was made.",
    });
  }

  const now = Math.floor(Date.now() / 1000).toString();
  const signature = await sha1(apiKey + apiSecret + now);
  const endpoint = new URL("https://api.podcastindex.org/api/1.0/add/byfeedurl");
  endpoint.searchParams.set("url", feedUrl);

  let provider: Record<string, unknown>;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "User-Agent": "CrowRules Podcasting/1.0 (https://crowrulesentertainment-oss.github.io/podcasting/)",
        "X-Auth-Key": apiKey,
        "X-Auth-Date": now,
        "Authorization": signature,
      },
    });
    provider = await response.json() as Record<string, unknown>;
    if (!response.ok || String(provider.status).toLowerCase() === "false") {
      return reply(502, {
        error: "Podcast Index did not accept the feed. Check that the API key has write/publisher permission and review the provider response.",
        provider_status: response.status,
        provider_message: String(provider.description ?? provider.message ?? "Submission was not accepted.").slice(0, 300),
      });
    }
  } catch {
    return reply(502, { error: "Podcast Index could not be reached. No listing status was saved." });
  }

  const feedId = provider.feedId ?? provider.id ?? provider.feed_id;
  const feedIdText = feedId == null ? null : String(feedId);
  const listedUrl = feedIdText && /^\d+$/.test(feedIdText)
    ? "https://podcastindex.org/podcast/" + feedIdText
    : null;
  const status = listedUrl ? "listed" : "submitted";
  const { error: saveError } = await client.from("podcast_distribution_submissions").upsert({
    podcast_id: show.id,
    directory: "podcast_index",
    status,
    listing_url: listedUrl,
    provider_reference: feedIdText,
    submitted_at: new Date().toISOString(),
    last_checked_at: new Date().toISOString(),
    notes: String(provider.description ?? provider.message ?? "Podcast Index accepted the submission request.").slice(0, 1000),
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: "podcast_id,directory" });
  if (saveError) {
    return reply(502, { error: "Podcast Index responded, but CrowRules could not save the listing status. Contact support before retrying." });
  }
  return reply(200, { ok: true, status, listing_url: listedUrl, provider_reference: feedIdText });
});
