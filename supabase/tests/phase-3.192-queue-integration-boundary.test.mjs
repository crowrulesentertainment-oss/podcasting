import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {createEpisodePlaylistOfflineQueue,createMemoryQueueStore} from "../../prototypes/episode-playlist-offline-queue.js";
import {createPlaylistQueueLifecycle} from "../../prototypes/playlist-queue-lifecycle.js";
import {createPlaylistQueueReadAdapter} from "../../prototypes/playlist-queue-read-adapter.js";

const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";
const P="20000000-0000-4000-8000-000000000001";
const E="30000000-0000-4000-8000-000000000001";
const OP="40000000-0000-4000-8000-000000000001";
const operation={protocol:"episode-playlist-sync/v1",operation_id:OP,action:"episode.add",playlist_id:P,expected_revision:1,episode_id:E};
const queueSource=()=>readFileSync(new URL("../../assets/js/listener-studio.js",import.meta.url),"utf8");

test("production Listener Studio remains on the existing direct playlist writer",()=>{
 const source=queueSource();
 const pattern=/supabase\.from\("(cr_podcast_playlists_v5|cr_podcast_playlist_items_v5)"\)\.(insert|upsert|update|delete)\(/g;
 const writes=[...source.matchAll(pattern)].map(x=>x[1]+"."+x[2]);
 assert.equal(writes.length,6);
 assert.deepEqual(writes.filter(x=>x.startsWith("cr_podcast_playlists_v5.")).sort(),["cr_podcast_playlists_v5.delete","cr_podcast_playlists_v5.insert","cr_podcast_playlists_v5.update"]);
 assert.deepEqual(writes.filter(x=>x.startsWith("cr_podcast_playlist_items_v5.")).sort(),["cr_podcast_playlist_items_v5.delete","cr_podcast_playlist_items_v5.upsert","cr_podcast_playlist_items_v5.upsert"]);
 for(const forbidden of ["playlist-queue-lifecycle.js","episode-playlist-offline-queue.js","playlist-queue-read-adapter.js","playlist-full-sync-integration.js","playlist-sync-handoff.js","sendEpisodePlaylistOperation"])
  assert.equal(source.includes(forbidden),false,"production Listener Studio must not import or invoke "+forbidden);
});

test("Listener Studio session identity is not yet suitable for trusted queue binding",()=>{
 const source=queueSource();
 assert.match(source,/user\s*=\s*session\.user/);
 assert.match(source,/supabase\.auth\.getSession\s*\(/);
 assert.doesNotMatch(source,/supabase\.auth\.getUser\s*\(/);
});

test("queue lifecycle defaults OFF, rejects unverified binding, and sign-out locks access",async()=>{
 const queue=createEpisodePlaylistOfflineQueue({store:createMemoryQueueStore(),now:()=>1000});
 await queue.enqueue({ownerId:A,playlistKey:"playlist:"+P,operation});
 const lifecycle=createPlaylistQueueLifecycle({queue});
 assert.equal(lifecycle.canSynchronize(),false);
 await assert.rejects(()=>lifecycle.bindVerifiedAccount({userId:A,verified:false}));
 await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 assert.equal(lifecycle.canSynchronize(),false);
 assert.equal((await lifecycle.diagnostics()).total,1);
 lifecycle.signOut();
 assert.deepEqual(lifecycle.getAccountState(),{state:"signed_out"});
 assert.equal((await lifecycle.diagnostics()).state,"locked");
 assert.equal((await lifecycle.diagnostics()).total,0);
 assert.equal((await queue.list({ownerId:A})).length,1,"sign-out locks access but preserves locally persisted account data");
});

test("read adapter derives identity from lifecycle and rejects cross-account rows",async()=>{
 const queue={list:async()=>[]};
 const lifecycle=createPlaylistQueueLifecycle({queue});
 await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 let received;
 const adapter=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(args){received=args;return [{owner_id:A,status:"queued",attempts:0,created_at:1,updated_at:2,operation}];}}});
 const result=await adapter.dashboard();
 assert.deepEqual(received,{accountId:A});
 assert.equal(result.featureEnabled,false);
 const mismatch=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(){return [{owner_id:B,status:"queued",attempts:0,created_at:1,updated_at:2,operation}];}}});
 await assert.rejects(()=>mismatch.dashboard(),/different account/);
});

test("uncertain offline operations have no direct retry shortcut",async()=>{
 const queue=createEpisodePlaylistOfflineQueue({store:createMemoryQueueStore(),now:()=>1000});
 await queue.enqueue({ownerId:A,playlistKey:"playlist:"+P,operation});
 const claim=await queue.claimNext({ownerId:A,workerId:"synthetic"});
 await queue.markUncertain({operationId:OP,leaseToken:claim.leaseToken});
 assert.equal("retryUncertain" in queue,false);
 assert.equal((await queue.list({ownerId:A}))[0].status,"uncertain");
});

test("older automatic-retry coordinator remains isolated from production Listener Studio",()=>{
 const source=queueSource();
 assert.match(readFileSync(new URL("../../prototypes/collection-sync-client.js",import.meta.url),"utf8"),/status:\s*["']retryable["']/);
 assert.equal(source.includes("collection-sync-client.js"),false);
 assert.equal(source.includes("playlist-full-sync-integration.js"),false);
});
