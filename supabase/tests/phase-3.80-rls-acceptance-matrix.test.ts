import { assert, assertStringIncludes } from "jsr:@std/assert@1";

Deno.test("Phase 3.80 RLS matrix covers observed application data surfaces", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.80-RLS-ACCEPTANCE-MATRIX.md");
  for (const marker of [
    "NOT YET VERIFIED",
    "podcasts",
    "podcast_public_episodes",
    "cr_listener_history_652",
    "cr_podcast_playlists_v5",
    "podcast_community_circle_members",
    "podcast_episode_editorial_reviews",
    "podcast_creator_notifications",
    "podcast_editorial_notification_outbox",
    "Two-user acceptance test matrix",
    "owner transfer",
    "security_invoker",
    "Storage",
    "Realtime",
    "production project must not be substituted"
  ]) assertStringIncludes(doc, marker);
  assert(doc.includes("No production database query"));
});

Deno.test("Phase 3.80 test matrix explicitly rejects browser-only authorization", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.80-RLS-ACCEPTANCE-MATRIX.md");
  assertStringIncludes(doc, "Hiding a browser panel");
  assertStringIncludes(doc, "TO authenticated");
  assertStringIncludes(doc, "WITH CHECK");
  assertStringIncludes(doc, "server-side");
});
