import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const headers = {
  "Content-Type": "application/rss+xml; charset=utf-8",
  "Cache-Control": "public, max-age=300",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
};
const escapeXml = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
const cdata = (value: unknown) =>
  "<![CDATA[" + String(value ?? "").replaceAll("]]>", "]]]]><![CDATA[>") + "]]>";

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("GET or HEAD required", { status: 405, headers });
  }

  try {
    const requestUrl = new URL(request.url);
    const slug = requestUrl.searchParams.get("slug")?.trim() || "";
    if (!/^[a-z0-9][a-z0-9-]{0,119}$/i.test(slug)) {
      return new Response("Valid podcast slug required", { status: 400, headers });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!supabaseUrl || !anonKey) {
      return new Response("Feed service unavailable", { status: 503, headers });
    }
    const db = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: podcast, error: podcastError } = await db
      .from("podcasts")
      .select("id,title,slug,description,website_url,artwork_url,author_name,language,explicit_content,category,status")
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();
    if (podcastError) throw podcastError;
    if (!podcast) return new Response("Podcast not found", { status: 404, headers });

    // Public RSS includes only explicitly published, active, free episodes.
    // audio_url is read only as a presence flag; the feed never embeds it.
    const { data: episodes, error: episodesError } = await db
      .from("podcast_episodes")
      .select("id,title,slug,description,published_at,duration_seconds,audio_url,media_asset_id,thumbnail_url,is_explicit,episode_number,season_number")
      .eq("podcast_id", podcast.id)
      .eq("status", "published")
      .eq("is_published", true)
      .eq("is_active", true)
      .eq("access_level", "free")
      .order("published_at", { ascending: false })
      .limit(100);
    if (episodesError) throw episodesError;

    const defaultSite = "https://crowrulesentertainment-oss.github.io/podcasting/";
    const siteCandidate = podcast.website_url || defaultSite;
    const siteUrl = /^https:\/\//i.test(siteCandidate) ? siteCandidate : defaultSite;
    const enclosureBase = new URL("/functions/v1/podcast-rss-enclosure", supabaseUrl);
    const items = (episodes || []).map((episode: any) => {
      const duration = Math.max(0, Number(episode.duration_seconds || 0));
      const minutes = Math.floor(duration / 60);
      const seconds = String(Math.floor(duration % 60)).padStart(2, "0");
      const enclosureUrl = new URL(enclosureBase);
      enclosureUrl.searchParams.set("episode_id", episode.id);
      const hasMedia = Boolean((episode.audio_url && /^https:\/\//i.test(episode.audio_url)) || episode.media_asset_id);
      return "<item><title>" + cdata(episode.title) + "</title>" +
        "<description>" + cdata(episode.description || "") + "</description>" +
        "<guid isPermaLink=\"false\">" + escapeXml(episode.id) + "</guid>" +
        (episode.published_at ? "<pubDate>" + new Date(episode.published_at).toUTCString() + "</pubDate>" : "") +
        "<link>" + escapeXml(siteUrl + "?episode=" + encodeURIComponent(episode.slug || episode.id)) + "</link>" +
        (hasMedia ? "<enclosure url=\"" + escapeXml(enclosureUrl.toString()) + "\" length=\"0\" type=\"audio/mpeg\" />" : "") +
        "<itunes:summary>" + cdata(episode.description || "") + "</itunes:summary>" +
        "<itunes:duration>" + minutes + ":" + seconds + "</itunes:duration>" +
        "<itunes:explicit>" + (episode.is_explicit ? "true" : "false") + "</itunes:explicit>" +
        (episode.episode_number != null ? "<itunes:episode>" + Number(episode.episode_number) + "</itunes:episode>" : "") +
        (episode.season_number != null ? "<itunes:season>" + Number(episode.season_number) + "</itunes:season>" : "") +
        (episode.thumbnail_url && /^https:\/\//i.test(episode.thumbnail_url)
          ? "<itunes:image href=\"" + escapeXml(episode.thumbnail_url) + "\" />" : "") +
        "</item>";
    }).join("");

    const xml = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>' +
      "<title>" + cdata(podcast.title) + "</title>" +
      "<description>" + cdata(podcast.description || "") + "</description>" +
      "<link>" + escapeXml(siteUrl) + "</link>" +
      "<language>" + escapeXml(podcast.language || "en-us") + "</language>" +
      "<itunes:author>" + cdata(podcast.author_name || "CrowRules") + "</itunes:author>" +
      "<itunes:explicit>" + (podcast.explicit_content ? "true" : "false") + "</itunes:explicit>" +
      (podcast.artwork_url && /^https:\/\//i.test(podcast.artwork_url)
        ? "<itunes:image href=\"" + escapeXml(podcast.artwork_url) + "\" />" : "") +
      items + "</channel></rss>";

    return new Response(request.method === "HEAD" ? null : xml, { headers });
  } catch (error) {
    console.error("RSS generation failed", error);
    return new Response("Feed generation failed", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" },
    });
  }
});
