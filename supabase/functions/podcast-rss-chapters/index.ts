import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const headers = {
  "content-type": "application/json+chapters; charset=utf-8",
  "cache-control": "public, max-age=300",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "Content-Type"
};
const response = (body: string | null, status = 200) => new Response(body, { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "GET" && req.method !== "HEAD") return response("{}", 405);

  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) return response("{}", 500);

  const id = new URL(req.url).searchParams.get("episode_id") || "";
  if (!uuid.test(id)) return response("{}", 400);

  const db = createClient(base, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: e, error } = await db.from("podcast_episodes")
    .select("podcast_id,status,is_published,is_active,access_level,chapters")
    .eq("id", id).eq("status", "published").eq("is_published", true)
    .eq("is_active", true).eq("access_level", "free").maybeSingle();
  if (error || !e) return response("{}", 404);

  const { data: p, error: pe } = await db.from("podcasts")
    .select("id").eq("id", e.podcast_id).eq("status", "published").maybeSingle();
  if (pe || !p) return response("{}", 404);

  const chapters = (Array.isArray(e.chapters) ? e.chapters : [])
    .map((chapter: any) => ({
      startTime: Number(chapter.start_time ?? chapter.start ?? NaN),
      title: String(chapter.title || "Chapter").trim().slice(0, 200) || "Chapter"
    }))
    .filter((chapter: { startTime: number; title: string }) =>
      Number.isFinite(chapter.startTime) && chapter.startTime >= 0
    )
    .sort((a: { startTime: number }, b: { startTime: number }) => a.startTime - b.startTime);

  return response(req.method === "HEAD" ? null : JSON.stringify({ version: "1.2.0", chapters }));
});