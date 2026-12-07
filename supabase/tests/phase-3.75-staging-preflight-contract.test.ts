import { assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("Phase 3.75 preflight records code-level catalog evidence without treating it as live schema proof", async () => {
  const report = await Deno.readTextFile("docs/PHASE-3.75-STAGING-IMPLEMENTATION-PREFLIGHT.md");
  const discover = await Deno.readTextFile("assets/js/discover.js");
  const detail = await Deno.readTextFile("assets/js/podcast-detail.js");
  const listener = await Deno.readTextFile("assets/js/listener-studio.js");
  const client = await Deno.readTextFile("assets/js/supabase-client.js");

  assertStringIncludes(discover, 'supabase.from("podcasts")');
  assertStringIncludes(discover, 'supabase.from("podcast_public_episodes")');
  assertStringIncludes(detail, '.eq("podcast_id",id)');
  assertStringIncludes(listener, 'supabase.from("cr_podcast_playlists_v5")');
  assertStringIncludes(listener, 'supabase.from("cr_podcast_playlist_items_v5")');
  assertStringIncludes(listener, 'episode_id:ep.id');
  assertStringIncludes(listener, 'cr-listener-custom-collections-v1:');
  assertStringIncludes(client, '@supabase/supabase-js@2.120.0');

  for (const marker of [
    "Repository-level implementation preflight: COMPLETE. Staging implementation: NO-GO.",
    "No staging project appeared in the connected account's returned project list.",
    "Actual PK constraint, SQL type, FK eligibility",
    "Data API configuration",
    "The production project was deliberately not queried"
  ]) assertStringIncludes(report, marker);
});
