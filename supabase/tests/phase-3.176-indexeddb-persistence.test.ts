import {assertEquals,assertRejects,assertThrows} from "jsr:@std/assert";
import {indexedDB} from "npm:fake-indexeddb@6.2.4";
import {createEpisodePlaylistOfflineQueue} from "../../prototypes/episode-playlist-offline-queue.js";
import {createIndexedDBQueueStore} from "../../prototypes/episode-playlist-indexeddb-store.js";
const USER="10000000-0000-4000-8000-000000000001",OTHER="10000000-0000-4000-8000-000000000002";
const PLAYLIST="20000000-0000-4000-8000-000000000002",EP="30000000-0000-4000-8000-000000000001";
const OP1="40000000-0000-4000-8000-000000000001",OP2="40000000-0000-4000-8000-000000000002";
const KEY="playlist:"+PLAYLIST,DB="phase-3-176-"+crypto.randomUUID();
const op=(id:string)=>({protocol:"episode-playlist-sync/v1",operation_id:id,action:"episode.add",playlist_id:PLAYLIST,expected_revision:1,episode_id:EP});
function queue(store:any){return createEpisodePlaylistOfflineQueue({store,now:()=>10000,leaseMs:5000});}
Deno.test("IndexedDB store persists queue data across adapter recreation",async()=>{
 const first=createIndexedDBQueueStore({indexedDB,databaseName:DB});await queue(first).enqueue({ownerId:USER,playlistKey:KEY,operation:op(OP1)});await first.close();
 const reopened=createIndexedDBQueueStore({indexedDB,databaseName:DB});assertEquals((await queue(reopened).list({ownerId:USER})).map((r:any)=>r.operation.operation_id),[OP1]);await reopened.close();
});
Deno.test("separate adapters coordinate competing tabs in atomic readwrite transactions",async()=>{
 const a=queue(createIndexedDBQueueStore({indexedDB,databaseName:DB+"-tabs"})),b=queue(createIndexedDBQueueStore({indexedDB,databaseName:DB+"-tabs"}));
 await a.enqueue({ownerId:USER,playlistKey:KEY,operation:op(OP1)});await a.enqueue({ownerId:USER,playlistKey:KEY,operation:op(OP2)});
 const [one,two]=await Promise.all([a.claimNext({ownerId:USER,workerId:"tab-one"}),b.claimNext({ownerId:USER,workerId:"tab-two"})]);
 assertEquals(one.record.operation.operation_id,OP1);assertEquals(two,null);
});
Deno.test("account records remain isolated when persisted",async()=>{
 const store=createIndexedDBQueueStore({indexedDB,databaseName:DB+"-accounts"}),q=queue(store);
 await q.enqueue({ownerId:USER,playlistKey:KEY,operation:op(OP1)});await q.enqueue({ownerId:OTHER,playlistKey:KEY,operation:op(OP2)});
 assertEquals((await q.list({ownerId:USER})).length,1);assertEquals((await q.list({ownerId:OTHER})).length,1);await store.close();
});
Deno.test("callback failures abort without committing partial state",async()=>{
 const store=createIndexedDBQueueStore({indexedDB,databaseName:DB+"-abort"});
 await assertRejects(()=>store.transact((s:any)=>{s.nextSequence=99;throw new Error("injected failure");}));
 assertEquals(await store.transact((s:any)=>s.nextSequence),1);await store.close();
});
Deno.test("asynchronous callbacks are rejected to prevent auto-closed transaction writes",async()=>{
 const store=createIndexedDBQueueStore({indexedDB,databaseName:DB+"-async"});
 await assertRejects(()=>store.transact(async (s:any)=>{s.nextSequence=42;}));
 assertEquals(await store.transact((s:any)=>s.nextSequence),1);await store.close();
});
Deno.test("missing IndexedDB factory and invalid state fail closed",async()=>{
 assertThrows(()=>createIndexedDBQueueStore({indexedDB:null}));
 const name=DB+"-corrupt",db=await new Promise<any>((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore("queue_state");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction("queue_state","readwrite");tx.objectStore("queue_state").put({records:"broken",nextSequence:1},"state");tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();
 const broken=createIndexedDBQueueStore({indexedDB,databaseName:name});await assertRejects(()=>broken.transact((s:any)=>s.records.length));await broken.close();
});
