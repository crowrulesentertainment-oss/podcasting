import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const rss = await readFile(new URL("../../supabase/drafts/phase-2-42/podcast-rss-feed/index.ts", import.meta.url), "utf8");
const playback = await readFile(new URL("../../supabase/drafts/phase-2-42/podcast-episode-playback/index.ts", import.meta.url), "utf8");
const enclosure = await readFile(new URL("../../supabase/drafts/phase-2-42/EXISTING-ENCLOSURE-REVIEW.md", import.meta.url), "utf8");

describe("Phase 2.42 public distribution contract", () => {
  it("limits RSS episodes to published, explicitly published, active, free rows", () => {
    for (const predicate of [
      '.eq("status", "published")',
      '.eq("is_published", true)',
      '.eq("is_active", true)',
      '.eq("access_level", "free")'
    ]) assert.ok(rss.includes(predicate), `RSS query must include ${predicate}`);
  });

  it("does not embed database audio URLs in public feed enclosures", () => {
    assert.match(rss, /podcast-rss-enclosure/);
    assert.match(rss, /searchParams\.set\("episode_id", episode\.id\)/);
    assert.match(rss, /const hasMedia = Boolean/);
    assert.match(rss, /episode\.audio_url && \/\^https:/);
    assert.doesNotMatch(rss, /<enclosure url=\\"\s*\+\s*escapeXml\(episode\.audio_url/);
  });

  it("does not select or emit podcast author email in RSS", () => {
    assert.doesNotMatch(rss, /author_email/);
    assert.match(rss, /author_name/);
  });

  it("requires HTTPS for public audio URLs and image URLs", () => {
    assert.match(playback, /\^https:/);
    assert.match(rss, /\^https:/);
  });

  it("requires the same four publication and access gates before playback", () => {
    for (const predicate of [
      '.eq("status", "published")',
      '.eq("is_published", true)',
      '.eq("is_active", true)',
      '.eq("access_level", "free")'
    ]) assert.ok(playback.includes(predicate), `Playback query must include ${predicate}`);
  });

  it("keeps private media delivery behind a verified user and owner-managed show", () => {
    assert.match(playback, /auth\.getUser\(token\)/);
    assert.match(playback, /\.eq\("user_id", asset\.owner_id\)/);
    assert.match(playback, /\.eq\("can_manage", true\)/);
    assert.match(playback, /createSignedUrl\(derivative, expiresIn\)/);
  });

  it("documents the separately reviewed enclosure endpoint", () => {
    assert.match(enclosure, /is_active=true/);
    assert.match(enclosure, /access_level=free/);
    assert.match(enclosure, /byte-range/i);
  });
});
