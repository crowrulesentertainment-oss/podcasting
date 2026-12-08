import { assertEquals } from "jsr:@std/assert";

const source = await Deno.readTextFile(new URL("../../assets/js/listener-studio.js", import.meta.url));
const tables = ["cr_podcast_playlists_v5", "cr_podcast_playlist_items_v5"];
const writes: Array<{table:string;method:string}> = [];
const pattern = /supabase\.from\("(cr_podcast_playlists_v5|cr_podcast_playlist_items_v5)"\)\.(insert|upsert|update|delete)\(/g;
for (const match of source.matchAll(pattern)) writes.push({ table: match[1], method: match[2] });

Deno.test("Phase 3.123 records all current direct playlist mutation types", () => {
  assertEquals(writes.length, 6);
  assertEquals(writes.filter(item => item.table === "cr_podcast_playlists_v5").map(item => item.method).sort(), ["delete", "insert", "update"]);
  assertEquals(writes.filter(item => item.table === "cr_podcast_playlist_items_v5").map(item => item.method).sort(), ["delete", "upsert", "upsert"]);
});

Deno.test("Phase 3.123 keeps production Listener Studio free of prototype queue imports", () => {
  for (const forbidden of ["listener-sync-runtime.js", "collection-sync-indexeddb.js", "collection-sync-client.js"]) {
    assertEquals(source.includes(forbidden), false, "Unexpected production integration: " + forbidden);
  }
});

Deno.test("Phase 3.123 keeps current episode membership semantics", () => {
  assertEquals(source.includes('select("episode_id,position,added_at")'), true);
  assertEquals(source.includes('episode_id:ep.id'), true);
  assertEquals(source.includes('select("id,name,description,is_public,created_at,updated_at")'), true);
});
