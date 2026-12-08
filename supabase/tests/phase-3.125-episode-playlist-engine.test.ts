import { assertStringIncludes, assertEquals } from "jsr:@std/assert";
const sql = await Deno.readTextFile(new URL("./phase-3.125-episode-playlist-engine.sql", import.meta.url));
Deno.test("Phase 3.125 fixture is disposable and episode-based", () => {
  assertStringIncludes(sql, "create schema phase3125");
  assertStringIncludes(sql, "episode_id uuid not null references phase3125.episodes(id)");
  assertStringIncludes(sql, "playlist_id uuid not null references phase3125.playlists(id)");
  assertStringIncludes(sql, "security invoker");
  assertStringIncludes(sql, "phase3125_auth.uid()");
  assertStringIncludes(sql, "rollback;");
  assertEquals(sql.includes("create or replace function auth.uid()"), false);
  assertEquals(sql.includes("create extension"), false);
});
Deno.test("transaction engine covers membership, full reorder, metadata and delete", () => {
  for (const action of ["episode.add","episode.remove","episode.reorder","playlist.update","playlist.delete"]) {
    assertStringIncludes(sql, action);
  }
  assertStringIncludes(sql, "ordered_episode_ids");
  assertStringIncludes(sql, "deferrable initially deferred");
  assertStringIncludes(sql, "revision=revision+1");
});
Deno.test("adversarial fixture exercises isolation and replay protections", () => {
  for (const phrase of ["idempotent replay failed","stale revision not rejected","incomplete reorder accepted",
    "draft episode accepted","cross-owner write accepted","RLS leaked Bob playlist","pg_advisory_xact_lock"]) {
    assertStringIncludes(sql, phrase);
  }
});

Deno.test("playlist creation is server-ID assigned and idempotent", () => {
  assertStringIncludes(sql, "create function phase3125.create_playlist");
  assertStringIncludes(sql, "v_playlist_id:=gen_random_uuid()");
  assertStringIncludes(sql, "action','playlist.create");
  assertStringIncludes(sql, "create idempotency returned a second playlist");
  assertStringIncludes(sql, "create idempotency payload mismatch accepted");
  assertStringIncludes(sql, "dependent operation failed after canonical ID acknowledgement");
  assertStringIncludes(sql, "alter column playlist_id drop not null");
});
