/**
 * Phase 3.134 — explicit episode-playlist conflict preview and resolution planning.
 * Pure planning only: it never sends requests or mutates persistence.
 */
const clone = value => structuredClone(value);
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const uniqueStrings = value => Array.isArray(value) && value.every(x => typeof x === "string" && x.length > 0) && new Set(value).size === value.length;
function validateSnapshot(value, label) {
  if (!isRecord(value) || !Number.isInteger(value.revision) || value.revision < 0 ||
      typeof value.playlistId !== "string" || !value.playlistId ||
      typeof value.ownerId !== "string" || !value.ownerId ||
      !isRecord(value.metadata) || !uniqueStrings(value.episodeIds) ||
      typeof value.deleted !== "boolean") {
    throw new TypeError("Invalid " + label + " playlist conflict snapshot");
  }
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
export function analyzePlaylistConflict({ local, server } = {}) {
  validateSnapshot(local, "local");
  validateSnapshot(server, "server");
  if (local.ownerId !== server.ownerId || local.playlistId !== server.playlistId) throw new Error("Playlist conflict account or playlist mismatch");
  const available = server.availableEpisodeIds;
  if (!uniqueStrings(available)) throw new TypeError("Server snapshot must include unique availableEpisodeIds");
  const availableSet = new Set(available);
  const unavailableLocalEpisodeIds = local.episodeIds.filter(id => !availableSet.has(id));
  const localOnly = local.episodeIds.filter(id => !server.episodeIds.includes(id));
  const serverOnly = server.episodeIds.filter(id => !local.episodeIds.includes(id));
  return Object.freeze({
    kind: server.deleted ? "server-deleted" : "revision-conflict",
    ownerId: server.ownerId,
    playlistId: server.playlistId,
    localRevision: local.revision,
    serverRevision: server.revision,
    metadataChanged: !same(local.metadata, server.metadata),
    membershipChanged: !same(local.episodeIds, server.episodeIds),
    localOnlyEpisodeIds: localOnly,
    serverOnlyEpisodeIds: serverOnly,
    unavailableLocalEpisodeIds,
    canKeepDevice: !server.deleted && unavailableLocalEpisodeIds.length === 0,
    canMergeMemberships: !server.deleted && unavailableLocalEpisodeIds.length === 0
  });
}
/**
 * Choices: keep-server, keep-device, merge-memberships, cancel.
 * operationIdFactory must return a fresh, unique ID for each planned operation.
 * Each planned mutation assumes the server increments revision exactly once.
 */
export function buildPlaylistConflictResolution({ local, server, choice, operationIdFactory } = {}) {
  const analysis = analyzePlaylistConflict({ local, server });
  if (!["keep-server","keep-device","merge-memberships","cancel"].includes(choice)) throw new TypeError("Unsupported playlist conflict choice");
  if (choice === "cancel") return { state:"cancelled", choice, operations:[], analysis };
  if (choice === "keep-server") return { state:"resolved-without-write", choice, operations:[], analysis, snapshot:clone(server) };
  if (server.deleted) return { state:"blocked", choice, reason:"server-playlist-deleted", operations:[], analysis };
  if (analysis.unavailableLocalEpisodeIds.length) return { state:"blocked", choice, reason:"local-episodes-unavailable", operations:[], analysis };
  if (typeof operationIdFactory !== "function") throw new TypeError("A fresh operation ID factory is required");
  const desiredIds = choice === "keep-device"
    ? [...local.episodeIds]
    : [...server.episodeIds, ...local.episodeIds.filter(id => !server.episodeIds.includes(id))];
  const desiredMetadata = choice === "keep-device" ? clone(local.metadata) : clone(server.metadata);
  const operations = [];
  const add = (type,payload) => {
    const id = operationIdFactory();
    if (typeof id !== "string" || !id || operations.some(op => op.id === id)) throw new Error("Operation ID factory must return unique non-empty IDs");
    operations.push({ id, type, payload:clone(payload), expectedRevision:server.revision + operations.length });
  };
  if (!same(desiredMetadata, server.metadata)) add("playlist.update", { metadata:desiredMetadata });
  for (const id of desiredIds) if (!server.episodeIds.includes(id)) add("episode.add", { episode_id:id });
  for (const id of server.episodeIds) if (!desiredIds.includes(id)) add("episode.remove", { episode_id:id });
  if (!same(desiredIds, server.episodeIds) && operations.length) add("episode.reorder", { episode_ids:desiredIds });
  return { state:operations.length ? "confirmation-required" : "already-satisfied", choice, baseRevision:server.revision, operations, analysis };
}
