import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EPISODE_DRAFT_LIMITS, validateEpisodeDraftPayload } from "../../assets/js/episode-draft-validation.js";

const valid = () => ({
  title: "Episode title",
  description: "Description",
  show_notes: "Notes",
  transcript: "Transcript",
  tags: ["history", "community"],
  chapters: ["Opening", { title: "Interview", startTime: "00:30" }]
});

describe("episode draft payload contract", () => {
  it("accepts supported editorial fields and chapter shapes", () => {
    assert.equal(validateEpisodeDraftPayload(valid()), null);
  });

  it("requires exactly the six approved fields", () => {
    const payload = valid();
    delete payload.transcript;
    assert.match(validateEpisodeDraftPayload(payload), /exactly the six/);
    assert.match(validateEpisodeDraftPayload({ ...valid(), status: "published" }), /exactly the six/);
  });

  it("enforces title and text field boundaries", () => {
    const payload = valid();
    payload.title = "x".repeat(EPISODE_DRAFT_LIMITS.title + 1);
    assert.match(validateEpisodeDraftPayload(payload), /title/);
    const description = valid();
    description.description = "x".repeat(EPISODE_DRAFT_LIMITS.description + 1);
    assert.match(validateEpisodeDraftPayload(description), /Description/);
    const notes = valid();
    notes.show_notes = "x".repeat(EPISODE_DRAFT_LIMITS.show_notes + 1);
    assert.match(validateEpisodeDraftPayload(notes), /Show notes/);
    const transcript = valid();
    transcript.transcript = "x".repeat(EPISODE_DRAFT_LIMITS.transcript + 1);
    assert.match(validateEpisodeDraftPayload(transcript), /Transcript/);
  });

  it("rejects empty, oversized, and non-string tags", () => {
    for (const tags of [["   "], ["x".repeat(61)], [42], Array(51).fill("tag")]) {
      assert.match(validateEpisodeDraftPayload({ ...valid(), tags }), /Tags|tag/);
    }
  });

  it("rejects unsupported and malformed chapter values", () => {
    for (const chapters of [[42], ["   "], ["x".repeat(201)],
      [{ title: "Opening", unsupported: true }],
      [{ title: "   " }],
      [{ start: -1 }],
      [{ startTime: " " }],
      Array(201).fill("chapter")]) {
      assert.match(validateEpisodeDraftPayload({ ...valid(), chapters }), /Chapter|chapter/);
    }
  });

  it("accepts supported chapter start aliases and non-negative numbers", () => {
    assert.equal(validateEpisodeDraftPayload({
      ...valid(), chapters: [{ name: "Opening", start_time: 0 }, { start: "00:45" }]
    }), null);
  });

  it("rejects payloads exceeding the aggregate 128 KB limit", () => {
    const payload = {
      ...valid(),
      description: "d".repeat(5000),
      show_notes: "n".repeat(20000),
      transcript: "t".repeat(100000),
      chapters: Array(200).fill("c".repeat(200))
    };
    assert.match(validateEpisodeDraftPayload(payload), /128 KB/);
  });
});
