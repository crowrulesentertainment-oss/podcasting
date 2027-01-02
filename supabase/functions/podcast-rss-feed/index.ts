import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const x = (v: unknown) => String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
const cdata = (v: unknown) => String(v ?? "").replaceAll("]]>", "]]]]><![CDATA[>");
const fail = (s: string, n: number) => new Response(s, { status: n, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

const extensionMime: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac",
  wav: "audio/wav", wave: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg",
  flac: "audio/flac", weba: "audio/webm", webm: "audio/webm"
};

async function externalAudio(url: string, requireVerifiedMime = false): Promise<{ url: string; len: number; type: string } | null> {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  // Reject YouTube watch domains before making any outbound request.
  if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be" || host.endsWith(".youtu.be")) return null;

  const redirect = requireVerifiedMime ? "error" : "follow";
  let len = 0;
  let type = "";
  let head: Response | null = null;
  try {
    head = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(8000), redirect });
    if (head.status === 405 || head.status === 501) {
      await head.body?.cancel();
      head = null;
    } else if (!head.ok) {
      return null;
    } else {
      len = Number(head.headers.get("content-length") || 0);
      type = (head.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!(Number.isFinite(len) && len > 0) || !type || type === "application/octet-stream") {
        await head.body?.cancel();
        head = null;
      }
    }
  } catch (_) {
    // Fall through to the bounded one-byte range probe when HEAD is unavailable.
  }

  if (!head) {
    // Some legitimate audio hosts reject HEAD. A one-byte range probe obtains MIME and total size.
    try {
      const probe = await fetch(url, {
        method: "GET",
        headers: { "Range": "bytes=0-0" },
        signal: AbortSignal.timeout(8000),
        redirect
      });
      if (!probe.ok && probe.status !== 206) {
        await probe.body?.cancel();
        return null;
      }
      type = (probe.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const total = (probe.headers.get("content-range") || "").split("/").pop() || "";
      len = Number(total) || Number(probe.headers.get("content-length") || 0);
      await probe.body?.cancel();
    } catch (_) {
      if (requireVerifiedMime) return null;
    }
  }

  if (requireVerifiedMime) {
    if (!["audio/mpeg", "audio/mp4"].includes(type) || !(Number.isFinite(len) && len > 0)) return null;
  } else {
    if (!type || type === "application/octet-stream") {
      const ext = parsed.pathname.split(".").pop()?.toLowerCase() || "";
      type = extensionMime[ext] || "";
    }
    if (!type.startsWith("audio/")) return null;
  }
  if (!(Number.isFinite(len) && len > 0)) return null;
  return { url, len, type };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "GET" && req.method !== "HEAD") return fail("GET or HEAD required", 405);
  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) return fail("RSS service unavailable", 500);

  const slug = new URL(req.url).searchParams.get("show") || "";
  if (!/^[a-z0-9-]{1,120}$/i.test(slug)) return fail("Valid show slug or UUID required", 400);

  const db = createClient(base, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const isUuid = /^[0-9a-f-]{36}$/i.test(slug);
  const showQuery = db.from("podcasts").select("id,title,slug,description,author_name,author_email,website_url,artwork_url,category,explicit_content,language,copyright,status").eq("status", "published");
  const { data: p, error: pe } = await showQuery.eq(isUuid ? "id" : "slug", slug).maybeSingle();
  if (pe) return fail("Could not load show", 500);
  if (!p) return fail("Published show not found", 404);

  const { data: eps, error: ee } = await db.from("podcast_episodes")
    .select("id,title,description,published_at,release_date,duration_seconds,episode_number,season_number,audio_url,rss_audio_url,video_url,artwork_url,thumbnail_url,show_notes,status,is_published,is_active,access_level,media_asset_id,is_explicit,chapters,tags")
    .eq("podcast_id", p.id).eq("status", "published").eq("is_published", true).eq("is_active", true)
    .eq("access_level", "free").order("published_at", { ascending: false }).limit(100);
  if (ee) return fail("Could not load episodes", 500);

  const fn = base + "/functions/v1";
  const items: Array<{ e: any; url: string; len: number; type: string }> = [];
  for (const e of eps || []) {
    // A separately uploaded distribution copy takes priority over any existing media-asset derivative.
    if (e.rss_audio_url) {
      let alternateUrl: URL;
      try { alternateUrl = new URL(e.rss_audio_url); } catch { alternateUrl = new URL("https://invalid.example"); }
      const prefix = base + "/storage/v1/object/public/crowrules-podcast-published/";
      if (alternateUrl.origin === new URL(base).origin && alternateUrl.href.startsWith(prefix)) {
        let objectPath = "";
        try { objectPath = decodeURIComponent(alternateUrl.pathname.slice(new URL(prefix).pathname.length)); }
        catch (_) { continue; }
        const pathParts = objectPath.split("/");
        const ownerId = pathParts[0] || "";
        if (pathParts.length >= 3 && pathParts[1] === p.id && /^[0-9a-f-]{36}$/i.test(ownerId)) {
          const { data: manager } = await db.from("podcast_creators").select("podcast_id")
            .eq("podcast_id", p.id).eq("user_id", ownerId).eq("can_manage", true).maybeSingle();
          if (manager) {
            const alternate = await externalAudio(e.rss_audio_url, true);
            if (alternate && ["audio/mpeg", "audio/mp4"].includes(alternate.type)) {
              items.push({ e, ...alternate });
              continue;
            }
          }
        }
      }
    }

    if (e.media_asset_id) {
      const { data: a, error } = await db.from("cr_creator_media_assets_62")
        .select("id,owner_id,asset_type,bucket_id,mime_type,size_bytes,duration_seconds,media_metadata").eq("id", e.media_asset_id).maybeSingle();
      if (error || !a || a.asset_type !== "audio" || a.bucket_id !== "crowrules-podcast-studio") continue;
      const d = a.media_metadata?.transcoding?.derivatives?.normalized_audio;
      if (a.media_metadata?.transcoding?.status !== "completed" || typeof d !== "string" || !d.startsWith(a.owner_id + "/derivatives/" + a.id + "/")) continue;
      const { data: m } = await db.from("podcast_creators").select("podcast_id")
        .eq("podcast_id", p.id).eq("user_id", a.owner_id).eq("can_manage", true).maybeSingle();
      if (!m) continue;
      const { data: signed } = await db.storage.from(a.bucket_id).createSignedUrl(d, 60);
      if (!signed?.signedUrl) continue;
      let length = 0;
      let type = "";
      try {
        const head = await fetch(signed.signedUrl, { method: "HEAD", signal: AbortSignal.timeout(8000) });
        if (head.ok) {
          length = Number(head.headers.get("content-length") || 0);
          type = (head.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        }
      } catch (_) { /* Do not publish an enclosure without verified length metadata. */ }
      const codec = String(a.media_metadata?.transcoding?.audio_profile?.codec || "").toLowerCase();
      const codecMime: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac" };
      const normalizedType = codecMime[codec] || type;
      if (!Number.isFinite(length) || length <= 0 || !normalizedType.startsWith("audio/")) continue;
      const episodeDuration = Number(e.duration_seconds) > 0 ? e.duration_seconds : (a.duration_seconds ?? a.media_metadata?.transcoding?.duration_seconds ?? null);
      items.push({ e: { ...e, duration_seconds: episodeDuration }, url: fn + "/podcast-rss-enclosure?episode_id=" + e.id, len: length, type: normalizedType });
    } else if (e.audio_url) {
      const metadata = await externalAudio(e.audio_url);
      if (metadata) items.push({ e, ...metadata });
    }
  }
  const image = p.artwork_url ? '<itunes:image href="' + x(p.artwork_url) + '"/>' : "";
  const appleCategories: Record<string, string> = {
    "Talk & Commentary": "Society & Culture",
    "True Crime": "True Crime",
    "Kids & Family": "Kids & Family",
    "Entertainment": "TV & Film"
  };
  const appleCategory = appleCategories[String(p.category || "").trim()] || "";
  const rssImage = p.artwork_url
    ? '<image><url>' + x(p.artwork_url) + '</url><title>' + x(p.title) + '</title><link>' + x(p.website_url || (fn + "/podcast-rss-feed?show=" + encodeURIComponent(p.slug))) + '</link></image>'
    : "";
  const itemXml = items.map(({ e, url, len, type }) => {
    const chapters = Array.isArray(e.chapters) && e.chapters.length
      ? '<podcast:chapters url="' + x(fn + "/podcast-rss-chapters?episode_id=" + e.id) + '" type="application/json+chapters"/>'
      : "";
    const duration = Number(e.duration_seconds) > 0 ? '<itunes:duration>' + Math.floor(Number(e.duration_seconds)) + '</itunes:duration>' : "";
    const episodeNumber = Number(e.episode_number) > 0 ? '<itunes:episode>' + Math.floor(Number(e.episode_number)) + '</itunes:episode>' : "";
    const seasonNumber = Number(e.season_number) > 0 ? '<itunes:season>' + Math.floor(Number(e.season_number)) + '</itunes:season>' : "";
    const art = e.artwork_url || e.thumbnail_url;
    const publishedDate = e.published_at || e.release_date || null;
    const pubDate = publishedDate && Number.isFinite(Date.parse(publishedDate))
      ? '<pubDate>' + new Date(publishedDate).toUTCString() + '</pubDate>'
      : "";
    return '<item><title>' + x(e.title) + '</title><guid isPermaLink="false">' + x(e.id) + '</guid>' + pubDate + '<description><![CDATA[' +
      cdata(e.show_notes || e.description || "") + ']]></description><enclosure url="' + x(url) + '" length="' + len +
      '" type="' + x(type) + '"/>' + duration + episodeNumber + seasonNumber + '<itunes:episodeType>full</itunes:episodeType>' + (art ? '<itunes:image href="' + x(art) + '"/>' : "") +
      chapters + '<itunes:explicit>' + (e.is_explicit ? "true" : "false") + '</itunes:explicit></item>';
  }).join("");

  const feedUrl = fn + "/podcast-rss-feed?show=" + encodeURIComponent(p.slug);
  const body = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel>' +
    '<title>' + x(p.title) + '</title><link>' + x(p.website_url || feedUrl) + '</link><description>' + x(p.description || "") +
    '</description><language>' + x(p.language || "en-us") + '</language><lastBuildDate>' + new Date().toUTCString() +
    '</lastBuildDate><atom:link href="' + x(feedUrl) + '" rel="self" type="application/rss+xml"/>' +
    (p.author_name ? '<itunes:author>' + x(p.author_name) + '</itunes:author>' : "") +
    (p.author_email ? '<itunes:owner><itunes:email>' + x(p.author_email) + '</itunes:email></itunes:owner>' : "") +
    rssImage + image + '<itunes:type>episodic</itunes:type>' +
    '<itunes:summary>' + x(p.description || "") + '</itunes:summary>' +
    '<itunes:explicit>' + (p.explicit_content ? "true" : "false") + '</itunes:explicit>' +
    (appleCategory ? '<itunes:category text="' + x(appleCategory) + '"/>' : "") + itemXml + '</channel></rss>';
  const headers = { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=60", "access-control-allow-origin": "*"};
  return new Response(req.method === "HEAD" ? null : body, { headers });
});