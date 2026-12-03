// Shared Creator Studio / remote RPC payload contract.
// Keep limits in sync with supabase/drafts/20261203_episode_drafts.sql.
export const EPISODE_DRAFT_LIMITS = Object.freeze({
  title: 160,
  description: 5000,
  show_notes: 20000,
  transcript: 100000,
  tags: 50,
  tagLength: 60,
  chapters: 200,
  chapterLength: 200,
  chapterStartLength: 100,
  payloadBytes: 131072
});

const supportedChapterKeys = new Set(["title", "name", "startTime", "start_time", "start"]);

export function validateEpisodeDraftPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return "Draft must be an object.";
  }
  const allowed = ["title", "description", "show_notes", "transcript", "tags", "chapters"];
  const keys = Object.keys(payload);
  if (keys.length !== allowed.length || allowed.some((key) => !Object.hasOwn(payload, key))) {
    return "Draft must contain exactly the six approved editorial fields.";
  }
  if (typeof payload.title !== "string" || !payload.title.trim() || payload.title.length > EPISODE_DRAFT_LIMITS.title) {
    return "Episode title must contain 1–160 characters.";
  }
  for (const [key, limit, label] of [
    ["description", EPISODE_DRAFT_LIMITS.description, "Description"],
    ["show_notes", EPISODE_DRAFT_LIMITS.show_notes, "Show notes"],
    ["transcript", EPISODE_DRAFT_LIMITS.transcript, "Transcript"]
  ]) {
    if (typeof payload[key] !== "string") return `${label} must be text.`;
    if (payload[key].length > limit) return `${label} must be ${limit.toLocaleString()} characters or fewer.`;
  }
  if (!Array.isArray(payload.tags) || payload.tags.length > EPISODE_DRAFT_LIMITS.tags) {
    return "Tags must be an array containing no more than 50 entries.";
  }
  for (const tag of payload.tags) {
    if (typeof tag !== "string" || !tag.trim() || tag.trim().length > EPISODE_DRAFT_LIMITS.tagLength) {
      return "Each tag must contain 1–60 non-whitespace characters.";
    }
  }
  if (!Array.isArray(payload.chapters) || payload.chapters.length > EPISODE_DRAFT_LIMITS.chapters) {
    return "Chapters must be an array containing no more than 200 entries.";
  }
  for (const chapter of payload.chapters) {
    if (typeof chapter === "string") {
      if (!chapter.trim() || chapter.length > EPISODE_DRAFT_LIMITS.chapterLength) {
        return "Chapter text must contain 1–200 characters.";
      }
      continue;
    }
    if (!chapter || typeof chapter !== "object" || Array.isArray(chapter)) {
      return "Each chapter must be text or a supported chapter object.";
    }
    if (Object.keys(chapter).some((key) => !supportedChapterKeys.has(key))) {
      return "Chapter objects contain unsupported fields.";
    }
    for (const key of ["title", "name"]) {
      if (Object.hasOwn(chapter, key) &&
          (typeof chapter[key] !== "string" || !chapter[key].trim() || chapter[key].length > EPISODE_DRAFT_LIMITS.chapterLength)) {
        return "Chapter titles and names must contain 1–200 characters.";
      }
    }
    for (const key of ["startTime", "start_time", "start"]) {
      if (!Object.hasOwn(chapter, key)) continue;
      const value = chapter[key];
      if (typeof value === "string") {
        if (!value.trim() || value.length > EPISODE_DRAFT_LIMITS.chapterStartLength) {
          return "Chapter start values must contain 1–100 characters.";
        }
      } else if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        return "Numeric chapter start values must be non-negative finite numbers.";
      }
    }
    if (!["title", "name", "startTime", "start_time", "start"].some((key) => Object.hasOwn(chapter, key))) {
      return "Chapter objects must include a title, name, or start value.";
    }
  }
  const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  if (bytes > EPISODE_DRAFT_LIMITS.payloadBytes) return "Draft content exceeds the 128 KB limit.";
  return null;
}
