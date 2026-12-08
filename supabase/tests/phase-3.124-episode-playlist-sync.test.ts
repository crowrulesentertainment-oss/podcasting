import { assertStringIncludes, assertEquals } from "jsr:@std/assert";

const design = await Deno.readTextFile("docs/PHASE-3.124-EPISODE-PLAYLIST-SYNC-ARCHITECTURE.md");
const listener = await Deno.readTextFile("assets/js/listener-studio.js");
const workflow = await Deno.readTextFile(".github/workflows/phase-3-119-client-contract.yml");

Deno.test("episode playlist sync contract is distinct from show collections", () => {
  assertStringIncludes(design, "episode_id");
  assertStringIncludes(design, "podcast_episodes.id");
  assertStringIncludes(design, "never a show/catalog ID");
  assertStringIncludes(design, "episode-playlist-sync/v1");
  assertStringIncludes(design, "playlist.create");
  assertStringIncludes(design, "episode.add");
  assertStringIncludes(design, "episode.remove");
  assertStringIncludes(design, "episode.reorder");
  assertStringIncludes(design, "playlist.update");
  assertStringIncludes(design, "playlist.delete");
});

Deno.test("reorder is a full-list atomic operation with optimistic revision", () => {
  assertStringIncludes(design, "ordered_episode_ids");
  assertStringIncludes(design, "atomically");
  assertStringIncludes(design, "expected_revision");
  assertStringIncludes(design, "reject duplicates");
  assertStringIncludes(design, "stale revision");
  assertStringIncludes(design, "No per-item network loop");
});

Deno.test("queue security and account lifecycle requirements are explicit", () => {
  assertStringIncludes(design, "SECURITY INVOKER");
  assertStringIncludes(design, "auth.uid()");
  assertStringIncludes(design, "Access tokens are never stored");
  assertStringIncludes(design, "On sign-out or account switch, pause and retain");
  assertStringIncludes(design, "Web Locks");
  assertStringIncludes(design, "explicit creator action");
});

Deno.test("production Listener Studio remains on one existing writer until approved cutover", () => {
  assertStringIncludes(listener, 'from("cr_podcast_playlist_items_v5")');
  assertStringIncludes(listener, 'from("cr_podcast_playlists_v5")');
  assertStringIncludes(listener, '.upsert({playlist_id:select.value,episode_id:ep.id,position}');
  assertStringIncludes(listener, "persistPlaylistOrder");
  assertStringIncludes(design, "Never send the same intent through both paths");
  assertStringIncludes(design, "default-OFF feature gate");
  assertStringIncludes(design, "production Listener Studio stays on the current direct-write implementation");
  assertEquals(listener.includes("episode-playlist-sync/v1"), false);
});

Deno.test("phase 3.124 boundary test is part of focused CI", () => {
  assertStringIncludes(workflow, "phase-3.124-episode-playlist-sync.test.ts");
  assertStringIncludes(workflow, "Run Phase 3.124 episode-playlist sync tests");
});
