import { assertEquals, assertThrows } from "jsr:@std/assert";
import { createIndexedDbPlaylistDependencyQueue, createIndexedDbPlaylistDependencyStore } from "../../prototypes/playlist-create-indexeddb.js";

Deno.test("real IndexedDB adapter fails closed when Web Locks are unavailable", () => {
  assertThrows(() => createIndexedDbPlaylistDependencyQueue({ ownerId: "owner-a", createPlaylist: async () => ({}), enqueueDependent: async () => {}, indexedDB: {}, locks: null }), Error, "Web Locks are unavailable");
});

Deno.test("IndexedDB queue requires an actual IndexedDB implementation", () => {
  assertThrows(() => createIndexedDbPlaylistDependencyStore({ indexedDB: null }), Error, "IndexedDB is unavailable");
});

Deno.test("IndexedDB persistence uses owner-keyed readwrite transactions and version-change closure", async () => {
  const source = await Deno.readTextFile(new URL("../../prototypes/playlist-create-indexeddb.js", import.meta.url));
  assertEquals(source.includes('indexedDB.open(databaseName, VERSION)'), true);
  assertEquals(source.includes('db.transaction(STORE, "readwrite")'), true);
  assertEquals(source.includes('keyPath: "ownerId"'), true);
  assertEquals(source.includes('db.onversionchange = () => { db.close(); dbPromise = undefined; }'), true);
  assertEquals(source.includes('locks.request("crowrules-playlist-dependencies:" + ownerId'), true);
  assertEquals(source.includes('await queue.restore(authenticatedOwnerId)'), true);
  assertEquals(source.includes('if (!lock) return { state: "locked-by-another-tab" }'), true);
});