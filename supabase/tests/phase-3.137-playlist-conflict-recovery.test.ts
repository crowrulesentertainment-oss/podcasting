import { assertEquals, assertRejects, assertThrows, assertStringIncludes } from "jsr:@std/assert";
import { createIndexedDbPlaylistConflictStore, createPlaylistConflictRecovery } from "../../prototypes/playlist-conflict-recovery.js";
const record={schemaVersion:1,ownerId:"owner-a",playlistId:"playlist-a",conflictId:"conflict-a",status:"reviewed",localSnapshot:{ownerId:"owner-a",playlistId:"playlist-a",revision:2},reviewedServerSnapshot:{ownerId:"owner-a",playlistId:"playlist-a",revision:3}};
function fakeStore(){
 const map=new Map();
 return {async load(o:string,p:string){return map.get(JSON.stringify([o,p]))||null;},async list(o:string){return [...map.entries()].filter(([k])=>JSON.parse(k)[0]===o).map(([,v])=>v);},async save(o:string,r:Record<string,any>){map.set(JSON.stringify([o,r.playlistId]),structuredClone(r));},async remove(o:string,p:string){map.delete(JSON.stringify([o,p]));},map};
}
const locks={async request(_name:string,_opts:Record<string,unknown>,fn:(lock:unknown)=>unknown){return fn({});}};
Deno.test("Phase 3.137 IndexedDB adapter is owner-keyed and transaction-backed",async()=>{
 const source=await Deno.readTextFile(new URL("../../prototypes/playlist-conflict-recovery.js",import.meta.url));
 for(const value of ['indexedDB.open(databaseName,VERSION)','keyPath:"recordKey"','db.transaction(STORE,"readwrite")','db.transaction(STORE,"readonly")','recordKey(ownerId,playlistId)'])assertStringIncludes(source,value);
 assertThrows(()=>createIndexedDbPlaylistConflictStore({indexedDB:null}),Error,"IndexedDB is unavailable");
});
Deno.test("conflict records save and restore across recovery instances",async()=>{
 const store=fakeStore(),a=createPlaylistConflictRecovery({ownerId:"owner-a",store,locks});
 const saved=await a.save("owner-a",record);assertEquals(saved.state,"saved");
 const restored=await createPlaylistConflictRecovery({ownerId:"owner-a",store,locks}).load("owner-a","playlist-a");
 assertEquals(restored.state,"restored");assertEquals(restored.record.conflictId,"conflict-a");
});
Deno.test("account switching fails closed and records are never listed across owners",async()=>{
 const store=fakeStore(),a=createPlaylistConflictRecovery({ownerId:"owner-a",store,locks});
 await a.save("owner-a",record);
 await assertRejects(()=>a.load("owner-b","playlist-a"),Error,"account mismatch");
 const b=createPlaylistConflictRecovery({ownerId:"owner-b",store,locks});
 assertEquals((await b.list("owner-b")).records.length,0);
});
Deno.test("malformed and cross-account records are preserved but not restored",async()=>{
 const store=fakeStore(),a=createPlaylistConflictRecovery({ownerId:"owner-a",store,locks});
 await store.save("owner-a",{...record,ownerId:"owner-b"});
 assertEquals((await a.load("owner-a","playlist-a")).state,"invalid-record");
 assertEquals((await a.list("owner-a")).invalid.length,1);
});
Deno.test("missing Web Locks and lock contention fail closed",async()=>{
 assertThrows(()=>createPlaylistConflictRecovery({ownerId:"owner-a",store:fakeStore(),locks:null}),Error,"Web Locks");
 const recovery=createPlaylistConflictRecovery({ownerId:"owner-a",store:fakeStore(),locks:{request:async(_name:string,_opts:Record<string,unknown>,fn:(lock:unknown)=>unknown)=>fn(null)}});
 assertEquals((await recovery.list("owner-a")).state,"locked-by-another-tab");
});
Deno.test("existing conflict IDs cannot be silently replaced",async()=>{
 const store=fakeStore(),a=createPlaylistConflictRecovery({ownerId:"owner-a",store,locks});
 await a.save("owner-a",record);
 await assertRejects(()=>a.save("owner-a",{...record,conflictId:"different-conflict"}),Error,"explicitly removed");
});
Deno.test("removal is explicit and scoped to the active account",async()=>{
 const store=fakeStore(),a=createPlaylistConflictRecovery({ownerId:"owner-a",store,locks});
 await a.save("owner-a",record);assertEquals((await a.remove("owner-a","playlist-a")).state,"removed");
 assertEquals((await a.load("owner-a","playlist-a")).state,"not-found");
});
