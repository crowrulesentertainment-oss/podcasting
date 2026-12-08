/**
 * Phase 3.135 — guarded conflict-resolution review and execution boundary.
 * Inject adapters; no production endpoint or persistence is configured here.
 */
import { analyzePlaylistConflict, buildPlaylistConflictResolution } from "./playlist-conflict-resolution.js";

function sameRevision(a,b) {
  return a && b && a.ownerId === b.ownerId && a.playlistId === b.playlistId &&
    Number.isInteger(a.revision) && Number.isInteger(b.revision) &&
    a.revision === b.revision;
}
export async function reviewPlaylistConflict({ local, fetchLatest, choice, operationIdFactory } = {}) {
  if (typeof fetchLatest !== "function") throw new TypeError("fetchLatest adapter is required");
  const server = await fetchLatest({ ownerId:local?.ownerId, playlistId:local?.playlistId });
  const analysis = analyzePlaylistConflict({ local, server });
  const plan = choice ? buildPlaylistConflictResolution({ local, server, choice, operationIdFactory }) : null;
  return Object.freeze({ state:"review-required", serverRevision:server.revision, analysis, plan });
}
/**
 * Re-fetches the authoritative snapshot after explicit user confirmation.
 * execute must atomically enforce each expectedRevision server-side. This module
 * never assumes client-side revision checks alone prevent races.
 */
export async function confirmPlaylistConflict({
  local, reviewed, choice, fetchLatest, confirm, execute, operationIdFactory
} = {}) {
  if (!reviewed || reviewed.state !== "review-required") throw new Error("A current review is required");
  if (typeof fetchLatest !== "function" || typeof confirm !== "function" || typeof execute !== "function") {
    throw new TypeError("fetchLatest, confirm, and execute adapters are required");
  }
  if (typeof confirm !== "function" || await confirm(reviewed) !== true) {
    return { state:"cancelled", reason:"user-did-not-confirm" };
  }
  const latest = await fetchLatest({ ownerId:local?.ownerId, playlistId:local?.playlistId });
  if (!sameRevision({ ...reviewed.analysis, revision:reviewed.serverRevision }, latest)) {
    return { state:"stale-review", reason:"server-revision-changed", latestRevision:latest?.revision ?? null };
  }
  const fresh = buildPlaylistConflictResolution({ local, server:latest, choice, operationIdFactory });
  if (fresh.state === "blocked") return { state:"blocked", reason:fresh.reason, analysis:fresh.analysis };
  if (fresh.state === "cancelled" || fresh.state === "resolved-without-write" || fresh.state === "already-satisfied") {
    return { state:fresh.state, plan:fresh };
  }
  const result = await execute({
    ownerId:latest.ownerId, playlistId:latest.playlistId,
    baseRevision:latest.revision, operations:fresh.operations
  });
  return { state:"submitted", plan:fresh, result };
}
