import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SITE = "https://crowrulesentertainment-oss.github.io/podcasting";
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const safeImage = (value: unknown) => {
  const raw = String(value ?? "").trim();
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
};
const youtubeId = (value: unknown) => {
  const raw = String(value ?? "").trim();
  if (/^[\w-]{11}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    const id = u.hostname === "youtu.be"
      ? u.pathname.split("/").filter(Boolean)[0]
      : u.searchParams.get("v") || (u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? "");
    return /^[\w-]{11}$/.test(id) ? id : "";
  } catch { return ""; }
};
const html = (title: string, description: string, image: string, canonical: string, shareUrl: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="CrowRules Podcasting">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(shareUrl)}"><meta property="og:image" content="${esc(image)}">
<meta property="og:image:secure_url" content="${esc(image)}"><meta property="og:image:alt" content="${esc(title)} episode artwork">
<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="480"><meta property="og:image:height" content="360">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(image)}">
</head><body><p>Continue to <a href="${esc(canonical)}">CrowRules Podcasting</a>.</p></body></html>`;
Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  const id = url.searchParams.get("id") || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return new Response("A valid episode ID is required.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  try {
    const base = Deno.env.get("SUPABASE_URL")!;
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    const apiKey = keys.default || Deno.env.get("SUPABASE_ANON_KEY") || "";
    if (!base || !apiKey) throw new Error("Public database credentials are unavailable.");
    const headers = { apikey: apiKey, Authorization: "Bearer " + apiKey };
    const episodeUrl = new URL("/rest/v1/podcast_episodes", base);
    episodeUrl.search = new URLSearchParams({
      id: "eq." + id, status: "eq.published", is_published: "eq.true", is_active: "eq.true",
      select: "id,podcast_id,title,description,artwork_url,thumbnail_url,video_url,youtube_video_id,published_at",
      limit: "1",
    }).toString();
    const er = await fetch(episodeUrl, { headers });
    if (!er.ok) throw new Error("Episode lookup failed (" + er.status + ").");
    const episodes = await er.json();
    const e = episodes?.[0];
    if (!e) return new Response("This episode is not available for sharing.", { status: 404 });
    const showUrl = new URL("/rest/v1/podcasts", base);
    showUrl.search = new URLSearchParams({ id: "eq." + e.podcast_id, status: "eq.published", select: "id,title,artwork_url", limit: "1" }).toString();
    const sr = await fetch(showUrl, { headers });
    if (!sr.ok) throw new Error("Show lookup failed (" + sr.status + ").");
    const shows = await sr.json();
    const show = shows?.[0];
    const title = String(e.title || "CrowRules Podcasting Episode");
    const showTitle = String(show?.title || "CrowRules Podcasting");
    const description = String(e.description || ("Listen to " + title + " from " + showTitle + " on CrowRules Podcasting.")).replace(/\s+/g, " ").slice(0, 280);
    const yt = youtubeId(e.youtube_video_id || e.video_url);
    const image = safeImage(e.artwork_url) || safeImage(e.thumbnail_url) ||
      (yt ? "https://i.ytimg.com/vi/" + yt + "/hqdefault.jpg" : "") ||
      safeImage(show?.artwork_url) || SITE + "/assets/images/crowrules-app-icon.svg";
    const canonical = SITE + "/episode/?id=" + encodeURIComponent(id);
    const userAgent = req.headers.get("user-agent") || "";
    const isCrawler = /(facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|WhatsApp|Discordbot|TelegramBot|Pinterestbot|redditbot|Googlebot)/i.test(userAgent);
    if (!isCrawler) return new Response(null, { status: 302, headers: { "Location": canonical, "Cache-Control": "public, max-age=300" } });
    const shareUrl = url.origin + url.pathname + "?id=" + encodeURIComponent(id);
    const body = html(title, description, image, canonical, shareUrl);
    return new Response(req.method === "HEAD" ? null : body, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=900", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" },
    });
  } catch (error) {
    console.error("Episode share preview failed:", error);
    return new Response("Episode share preview is temporarily unavailable.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
});