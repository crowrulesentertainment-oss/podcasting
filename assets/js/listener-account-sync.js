import { mergeListenerIds, buildListenerQueueRows } from "./listener-sync.js";

const SAVED_TABLE = "podcast_user_saved_episodes";
const QUEUE_TABLE = "podcast_user_queue";

async function currentUserId(client) {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data?.session?.user?.id || null;
}

function assertSameAccount(expectedUserId, actualUserId) {
  if (!actualUserId || actualUserId !== expectedUserId) {
    const error = new Error("Your account changed during sync. Please try again.");
    error.code = "LISTENER_SYNC_ACCOUNT_CHANGED";
    throw error;
  }
}

async function readRows(client, table, columns, userId, orderColumn) {
  let query = client.from(table).select(columns).eq("user_id", userId);
  if (orderColumn) query = query.order(orderColumn, { ascending: true });
  const { data, error } = await query;
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Opt-in, owner-scoped sync for saved episode membership and queue only.
 * Callers must pass the current catalog's eligible episode IDs. No history,
 * playlist, audio URL, privileged RPC, or schema mutation is involved.
 */
export async function syncListenerAccount({
  client,
  userId,
  optedIn,
  savedIds = [],
  queueIds = [],
  eligibleEpisodeIds = []
}) {
  if (!optedIn) return { synced: false, reason: "opted-out" };
  if (!client?.auth?.getSession || !client?.from) throw new TypeError("A configured Supabase client is required.");
  if (typeof userId !== "string" || !userId.trim()) throw new TypeError("An authenticated user ID is required.");

  assertSameAccount(userId, await currentUserId(client));
  const [remoteSaved, remoteQueue] = await Promise.all([
    readRows(client, SAVED_TABLE, "episode_id,created_at", userId, "created_at"),
    readRows(client, QUEUE_TABLE, "episode_id,position,added_at", userId, "position")
  ]);
  assertSameAccount(userId, await currentUserId(client));

  const mergedSaved = mergeListenerIds(savedIds, remoteSaved, eligibleEpisodeIds);
  const mergedQueue = mergeListenerIds(queueIds, remoteQueue, eligibleEpisodeIds);
  const savedRows = mergedSaved.map((episode_id) => ({ user_id: userId, episode_id }));
  const queueRows = buildListenerQueueRows(userId, mergedQueue);

  if (savedRows.length) {
    const { error } = await client.from(SAVED_TABLE)
      .upsert(savedRows, { onConflict: "user_id,episode_id", ignoreDuplicates: true });
    if (error) throw error;
  }
  assertSameAccount(userId, await currentUserId(client));
  if (queueRows.length) {
    const { error } = await client.from(QUEUE_TABLE)
      .upsert(queueRows, { onConflict: "user_id,episode_id" });
    if (error) throw error;
  }
  assertSameAccount(userId, await currentUserId(client));
  return { synced: true, userId, savedIds: mergedSaved, queueIds: mergedQueue };
}
