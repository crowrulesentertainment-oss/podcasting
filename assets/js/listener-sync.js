const uniqueStrings = (values) => {
  const seen = new Set();
  return (Array.isArray(values) ? values : []).filter((value) => {
    if (typeof value !== "string" || !value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
};

export function mergeListenerIds(localIds, remoteRows, eligibleEpisodeIds) {
  const eligible = new Set(uniqueStrings(eligibleEpisodeIds));
  const remoteIds = (Array.isArray(remoteRows) ? [...remoteRows] : [])
    .filter((row) => row && typeof row.episode_id === "string")
    .sort((a, b) => {
      const position = Number(a.position) - Number(b.position);
      if (Number.isFinite(position) && position !== 0) return position;
      return String(a.added_at || a.created_at || "").localeCompare(String(b.added_at || b.created_at || ""));
    })
    .map((row) => row.episode_id);
  return uniqueStrings([...uniqueStrings(localIds), ...remoteIds]).filter((id) => eligible.has(id));
}

export function buildListenerQueueRows(userId, episodeIds, addedAt = new Date().toISOString()) {
  if (typeof userId !== "string" || !userId.trim()) throw new TypeError("An authenticated user ID is required.");
  return uniqueStrings(episodeIds).map((episode_id, position) => ({
    user_id: userId,
    episode_id,
    position,
    added_at: addedAt
  }));
}

export function listenerAccountStorageKey(userId) {
  if (typeof userId !== "string" || !userId.trim()) return "cr.listener-studio.v1";
  return "cr.listener-studio.v1:user:" + userId;
}
