import test from "node:test";
import assert from "node:assert/strict";
import { syncListenerAccount } from "../../assets/js/listener-account-sync.js";

function mockClient({ userIds = ["user-a", "user-a", "user-a", "user-a"], saved = [], queue = [], failTable = null } = {}) {
  const calls = [];
  let sessionIndex = 0;
  const client = {
    auth: { async getSession() {
      const id = userIds[Math.min(sessionIndex++, userIds.length - 1)];
      return { data: { session: id ? { user: { id } } : null }, error: null };
    } },
    from(table) {
      const query = { table, filters: [], ordering: null, payload: null, options: null };
      const chain = {
        select(columns) { query.columns = columns; return chain; },
        eq(column, value) { query.filters.push([column, value]); return chain; },
        order(column, options) { query.ordering = [column, options]; return chain; },
        then(resolve, reject) {
          calls.push({ ...query, operation: "select" });
          const data = table === "podcast_user_saved_episodes" ? saved : queue;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
        upsert(payload, options) {
          calls.push({ ...query, operation: "upsert", payload, options });
          return Promise.resolve({ error: failTable === table ? new Error("write failed") : null });
        }
      };
      return chain;
    }
  };
  return { client, calls };
}

test("opt-out performs no auth, reads, or writes", async () => {
  let authCalls = 0;
  const client = { auth: { async getSession() { authCalls++; } }, from() { throw new Error("unexpected query"); } };
  assert.deepEqual(await syncListenerAccount({ client, userId: "user-a", optedIn: false }), { synced: false, reason: "opted-out" });
  assert.equal(authCalls, 0);
});

test("sync merges local and remote saved/queue IDs without duplicate or ineligible episodes", async () => {
  const { client, calls } = mockClient({
    saved: [{ episode_id: "remote-save" }, { episode_id: "shared" }],
    queue: [{ episode_id: "remote-queue", position: 1 }, { episode_id: "shared", position: 0 }]
  });
  const result = await syncListenerAccount({
    client, userId: "user-a", optedIn: true,
    savedIds: ["local-save", "shared", "local-save"],
    queueIds: ["local-queue", "shared"],
    eligibleEpisodeIds: ["local-save", "shared", "remote-save", "local-queue", "remote-queue"]
  });
  assert.deepEqual(result.savedIds, ["local-save", "shared", "remote-save"]);
  assert.deepEqual(result.queueIds, ["local-queue", "shared", "remote-queue"]);
  const writes = calls.filter((call) => call.operation === "upsert");
  assert.equal(writes.length, 2);
  assert.ok(writes.every((call) => call.payload.every((row) => row.user_id === "user-a")));
  assert.equal(writes.find((call) => call.table === "podcast_user_queue").payload[0].position, 0);
  assert.ok(calls.every((call) => call.table !== "cr_listener_history_652" && call.table !== "podcast_playlists" && call.table !== "podcast_playlist_items"));
});

test("account change before first write aborts without mutations", async () => {
  const { client, calls } = mockClient({ userIds: ["user-a", "user-b"] });
  await assert.rejects(
    syncListenerAccount({ client, userId: "user-a", optedIn: true, eligibleEpisodeIds: [] }),
    { code: "LISTENER_SYNC_ACCOUNT_CHANGED" }
  );
  assert.equal(calls.filter((call) => call.operation === "upsert").length, 0);
});

test("account change between saved and queue writes prevents queue mutation", async () => {
  const { client, calls } = mockClient({ userIds: ["user-a", "user-a", "user-b"] });
  await assert.rejects(
    syncListenerAccount({ client, userId: "user-a", optedIn: true, savedIds: ["ep"], queueIds: ["ep"], eligibleEpisodeIds: ["ep"] }),
    { code: "LISTENER_SYNC_ACCOUNT_CHANGED" }
  );
  assert.equal(calls.filter((call) => call.operation === "upsert" && call.table === "podcast_user_saved_episodes").length, 1);
  assert.equal(calls.filter((call) => call.operation === "upsert" && call.table === "podcast_user_queue").length, 0);
});

test("missing authenticated identity is rejected before querying tables", async () => {
  const { client, calls } = mockClient({ userIds: [null] });
  await assert.rejects(syncListenerAccount({ client, userId: "user-a", optedIn: true }), { code: "LISTENER_SYNC_ACCOUNT_CHANGED" });
  assert.equal(calls.length, 0);
});

test("remote write failures are surfaced to preserve caller local-first fallback", async () => {
  const { client } = mockClient({ failTable: "podcast_user_saved_episodes" });
  await assert.rejects(
    syncListenerAccount({ client, userId: "user-a", optedIn: true, savedIds: ["ep"], eligibleEpisodeIds: ["ep"] }),
    /write failed/
  );
});
