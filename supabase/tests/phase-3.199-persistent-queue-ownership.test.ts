import {assertEquals,assertRejects} from "jsr:@std/assert";
import {indexedDB} from "npm:fake-indexeddb@6.2.4";
import {createEpisodePlaylistOfflineQueue} from "../../prototypes/episode-playlist-offline-queue.js";
import {createIndexedDBQueueStore} from "../../prototypes/episode-playlist-indexeddb-store.js";
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002";
const PLAYLIST="20000000-0000-4000-8000-000000000002",EP="30000000-0000-4000-8000-000000000001";
const OP1="40000000-0000-4000-8000-000000000001",OP2="40000000-0000-4000-8000-000000000002";
const KEY="playlist:"+PLAYLIST,DB="phase-3-199-"+crypto.randomUUID();
const op=(id:string)=>({protocol:"episode-playlist-sync/v1",operation_id:id,action:"episode.add",playlist_id:PLAYLIST,expected_revision:1,episode_id:EP});
function setup(name=DB){let t=10000;const store=createIndexedDBQueueStore({indexedDB,databaseName:name});return {store,q:createEpisodePlaylistOfflineQueue({store,now:()=>t,leaseMs:5000}),advance(n:number){t+=n;}};}

Deno.test("separate IndexedDB adapters retain independent account partitions",async()=>{
 const a=setup(DB+"-partitions"),b=setup(DB+"-partitions");
 await a.q.enqueue({ownerId:A,playlistKey:KEY,operation:op(OP1)});
 await b.q.enqueue({ownerId:B,playlistKey:KEY,operation:op(OP2)});
 assertEquals((await a.q.list({ownerId:A})).map((r:any)=>r.owner_id),[A]);
 assertEquals((await a.q.list({ownerId:B})).map((r:any)=>r.owner_id),[B]);
 assertEquals((await a.q.list({ownerId:A})).length,1);
 await a.store.close();await b.store.close();
});

Deno.test("account B cannot acknowledge account A's claim even with its operation and lease token",async()=>{
 const {store,q}=setup(DB+"-ack");
 await q.enqueue({ownerId:A,playlistKey:KEY,operation:op(OP1)});
 const claim=await q.claimNext({ownerId:A,workerId:"tab-a"});
 await assertRejects(()=>q.acknowledge({ownerId:B,operationId:OP1,leaseToken:claim.leaseToken,revision:2,playlistId:PLAYLIST}));
 assertEquals((await q.list({ownerId:A}))[0].status,"claimed");
 await q.acknowledge({ownerId:A,operationId:OP1,leaseToken:claim.leaseToken,revision:2,playlistId:PLAYLIST});
 assertEquals((await q.list({ownerId:A}))[0].status,"acknowledged");await store.close();
});

Deno.test("account B cannot change A's claimed operation to uncertain or conflict",async()=>{
 const {store,q}=setup(DB+"-mutations");
 await q.enqueue({ownerId:A,playlistKey:KEY,operation:op(OP1)});
 const claim=await q.claimNext({ownerId:A,workerId:"tab-a"});
 await assertRejects(()=>q.markUncertain({ownerId:B,operationId:OP1,leaseToken:claim.leaseToken}));
 await assertRejects(()=>q.recordConflict({ownerId:B,operationId:OP1,leaseToken:claim.leaseToken,revision:2,snapshot:{playlist_id:PLAYLIST,name:"x"}}));
 assertEquals((await q.list({ownerId:A}))[0].status,"claimed");await store.close();
});

Deno.test("expired-claim recovery mutates only the requesting account's records",async()=>{
 const {store,q,advance}=setup(DB+"-expiry");
 await q.enqueue({ownerId:A,playlistKey:KEY,operation:op(OP1)});
 await q.enqueue({ownerId:B,playlistKey:KEY,operation:op(OP2)});
 await q.claimNext({ownerId:A,workerId:"tab-a"});
 await q.claimNext({ownerId:B,workerId:"tab-b"});
 advance(6000);
 const next=await q.claimNext({ownerId:B,workerId:"tab-b-recovery"});
 assertEquals(next.record.operation.operation_id,OP2);
 assertEquals((await q.list({ownerId:A}))[0].status,"claimed");
 assertEquals((await q.list({ownerId:B}))[0].status,"claimed");await store.close();
});

Deno.test("owner is required for every claim-completion mutation",async()=>{
 const {store,q}=setup(DB+"-required");
 await q.enqueue({ownerId:A,playlistKey:KEY,operation:op(OP1)});
 const claim=await q.claimNext({ownerId:A,workerId:"tab-a"});
 await assertRejects(()=>q.acknowledge({operationId:OP1,leaseToken:claim.leaseToken,revision:2,playlistId:PLAYLIST} as any));
 await assertRejects(()=>q.markUncertain({operationId:OP1,leaseToken:claim.leaseToken} as any));
 await assertRejects(()=>q.recordConflict({operationId:OP1,leaseToken:claim.leaseToken,revision:2,snapshot:{playlist_id:PLAYLIST}} as any));
 await store.close();
});

Deno.test("queue intentionally exposes no record-delete shortcut",()=>{
 const {q}=setup(DB+"-delete");
 assertEquals("delete" in q,false);assertEquals("remove" in q,false);
});
