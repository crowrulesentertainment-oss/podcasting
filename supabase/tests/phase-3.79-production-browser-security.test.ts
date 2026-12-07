import { assertStringIncludes, assertNotMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";

const read = (path: string) => Deno.readTextFile(path);

Deno.test("Phase 3.79 browser source contains no privileged Supabase credentials", async () => {
  const paths = [
    "assets/js/config.js",
    "assets/js/supabase-client.js",
    "assets/js/auth-page.js",
    "assets/js/creator-workspace.js",
    "assets/js/listener-studio.js",
    "assets/js/notification-operations.js",
    "assets/js/notifications.js",
    "assets/js/discover.js",
    "assets/js/podcast-detail.js",
    "assets/js/episode-detail.js"
  ];
  const sources = await Promise.all(paths.map(read));
  const browserSource = sources.join("\n");
  assertNotMatch(browserSource, /SUPABASE_SERVICE_ROLE_KEY|sb_secret_|service_role/i);
  assertStringIncludes(await read("assets/js/config.js"), "sb_publishable_");
  assertStringIncludes(await read("assets/js/supabase-client.js"), "flowType: \"pkce\"");
});

Deno.test("Creator Studio authenticates and scopes account-owned data in client queries", async () => {
  const creator = await read("assets/js/creator-workspace.js");
  assertStringIncludes(creator, "supabase.auth.getUser()");
  assertStringIncludes(creator, '.eq("user_id", user.id)');
  assertStringIncludes(creator, '.eq("owner_id", user.id)');
  assertStringIncludes(creator, '.in("podcast_id", podcastIds)');
  const listener = await read("assets/js/listener-studio.js");
  assertStringIncludes(listener, '.eq("user_id",user.id)');
  assertStringIncludes(listener, '.eq("follower_id",user.id)');
});

Deno.test("remote episode draft RPC remains disabled by default", async () => {
  const config = await read("assets/js/config.js");
  const draftApi = await read("assets/js/episode-draft-api.js");
  assertStringIncludes(config, "enableRemoteEpisodeDrafts:false");
  assertStringIncludes(draftApi, "enableRemoteEpisodeDrafts === true");
});

Deno.test("admin UI gate is backed by server-side token and admin verification in operations endpoint", async () => {
  const operations = await read("supabase/functions/podcast-editorial-notification-operations/index.ts");
  assertStringIncludes(operations, "db.auth.getUser(match[1])");
  assertStringIncludes(operations, '.from("cr_admins")');
  assertStringIncludes(operations, '.eq("is_active", true)');
});

Deno.test("Phase 3.79 report does not claim live RLS verification", async () => {
  const report = await read("docs/PHASE-3.79-PRODUCTION-BROWSER-SECURITY-AUDIT.md");
  for (const marker of [
    "Live database/RLS verification: NOT PERFORMED",
    "not a security boundary",
    "Production security certification: NOT CLAIMED.",
    "No production SQL was run."
  ]) assertStringIncludes(report, marker);
});
