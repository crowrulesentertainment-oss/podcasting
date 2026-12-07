import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";

const matrixObjects = [
  ["podcasts", "SOURCE_CONFIRMED"],
  ["podcast_public_episodes", "SOURCE_CONFIRMED"],
  ["podcast_episodes", "SOURCE_CONFIRMED"],
  ["podcast_creators", "SOURCE_CONFIRMED"],
  ["cr_podcast_profiles_v5", "SOURCE_CONFIRMED"],
  ["cr_podcast_follows_65", "SOURCE_CONFIRMED"],
  ["cr_podcast_user_follows_v5", "SOURCE_CONFIRMED"],
  ["cr_listener_history_652", "SOURCE_CONFIRMED"],
  ["cr_podcast_playback_progress", "SOURCE_CONFIRMED"],
  ["cr_podcast_playlists_v5", "SOURCE_CONFIRMED"],
  ["cr_podcast_playlist_items_v5", "SOURCE_CONFIRMED"],
  ["crp_podcast_rankings", "SOURCE_CONFIRMED"],
  ["cr_podcast_user_achievements_v5", "SOURCE_CONFIRMED"],
  ["cr_podcast_social_notifications_v5", "SOURCE_CONFIRMED"],
  ["podcast_community_circles", "SOURCE_CONFIRMED"],
  ["podcast_community_circle_members", "SOURCE_CONFIRMED"],
  ["podcast_community_circle_posts", "SOURCE_CONFIRMED"],
  ["podcast_community_circle_replies", "SOURCE_CONFIRMED"],
  ["podcast_community_circle_events", "SOURCE_CONFIRMED"],
  ["podcast_community_circle_event_rsvps", "SOURCE_CONFIRMED"],
  ["podcast_episode_editorial_reviews", "SOURCE_CONFIRMED"],
  ["podcast_distribution_status", "SOURCE_CONFIRMED"],
  ["podcast_distribution_events", "SOURCE_CONFIRMED"],
  ["cr_podcast_admin_audit", "SOURCE_CONFIRMED"],
  ["cr_admins", "SOURCE_CONFIRMED"],
  ["cr_creator_notification_preferences", "SOURCE_CONFIRMED"],
  ["podcast_creator_notifications", "SOURCE_CONFIRMED"],
  ["cr_creator_media_assets_62", "SOURCE_CONFIRMED"],
  ["podcast_episode_comments", "SOURCE_CONFIRMED"],
  ["podcast_editorial_notification_outbox", "MIGRATION_CONFIRMED"],
] as const;

Deno.test("Phase 3.85 reconciles every Phase 3.80 object with explicit evidence status", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md");
  const matrix = await Deno.readTextFile("docs/PHASE-3.80-RLS-ACCEPTANCE-MATRIX.md");
  assertEquals(matrixObjects.length, 30);
  for (const [object, status] of matrixObjects) {
    assertStringIncludes(doc, "`" + object + "`");
    assertStringIncludes(doc, status);
    assertStringIncludes(matrix, "`" + object + "`");
  }
  assertStringIncludes(doc, "UNKNOWN_LIVE");
  assertStringIncludes(doc, "29 SOURCE_CONFIRMED objects and 1 MIGRATION_CONFIRMED object");
  assertStringIncludes(doc, "Production authorization remains NOT VERIFIED");
});

Deno.test("Phase 3.85 staging checklist requires paired controls and safe stop conditions", async () => {
  const doc = await Deno.readTextFile("docs/PHASE-3.85-SECURITY-OBJECT-RECONCILIATION.md");
  for (const marker of [
    "Gate 0", "Gate 1", "Gate 2", "Gate 3",
    "dedicated staging project", "cevylpnoexugwgygvtgu",
    "positive operation succeeds", "unauthorized operation is denied",
    "synthetic records only", "No hosted database was queried or changed"
  ]) assertStringIncludes(doc, marker);
  assert(doc.includes("Do not deploy migrations"));
});
