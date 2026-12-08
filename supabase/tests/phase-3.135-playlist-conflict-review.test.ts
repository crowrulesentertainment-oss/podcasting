import { assertEquals, assertRejects } from "jsr:@std/assert";
import { reviewPlaylistConflict, confirmPlaylistConflict } from "../../prototypes/playlist-conflict-review.js";
const local={ownerId:"o1",playlistId:"p1",revision:2,deleted:false,metadata:{name:"local"},episodeIds:["a","c"]};
const server={ownerId:"o1",playlistId:"p1",revision:3,deleted:false,metadata:{name:"server"},episodeIds:["a","b"],availableEpisodeIds:["a","b","c"]};
const ids=()=>{let i=0;return()=> "op-"+(++i)};
Deno.test("review produces a read-only conflict preview",async()=>{
 let calls=0;const r=await reviewPlaylistConflict({local,fetchLatest:async()=>{calls++;return server},choice:"merge-memberships",operationIdFactory:ids()});
 assertEquals(calls,1);assertEquals(r.state,"review-required");assertEquals(r.plan?.state,"confirmation-required");
});
Deno.test("declined confirmation never executes",async()=>{
 let executed=0;const reviewed=await reviewPlaylistConflict({local,fetchLatest:async()=>server});
 const r=await confirmPlaylistConflict({local,reviewed,choice:"keep-device",fetchLatest:async()=>server,confirm:async()=>false,execute:async()=>{executed++},operationIdFactory:ids()});
 assertEquals(r.state,"cancelled");assertEquals(executed,0);
});
Deno.test("revision change after review blocks stale plan",async()=>{
 let reads=0,executed=0;const reviewed=await reviewPlaylistConflict({local,fetchLatest:async()=>server});
 const newer={...server,revision:4};
 const r=await confirmPlaylistConflict({local,reviewed,choice:"keep-device",fetchLatest:async()=>++reads===1?newer:newer,confirm:async()=>true,execute:async()=>{executed++},operationIdFactory:ids()});
 assertEquals(r.state,"stale-review");assertEquals(executed,0);
});
Deno.test("confirmed current plan submits only through injected executor",async()=>{
 let executed=0;const reviewed=await reviewPlaylistConflict({local,fetchLatest:async()=>server});
 const r=await confirmPlaylistConflict({local,reviewed,choice:"merge-memberships",fetchLatest:async()=>server,confirm:async()=>true,execute:async (input: { baseRevision:number; operations: unknown[] })=>{executed++;assertEquals(input.baseRevision,3);return {accepted:true}},operationIdFactory:ids()});
 assertEquals(r.state,"submitted");assertEquals(executed,1);
});
Deno.test("missing adapters fail closed",async()=>{
 await assertRejects(()=>reviewPlaylistConflict({local}),TypeError,"fetchLatest");
 await assertRejects(()=>confirmPlaylistConflict({local,reviewed:{state:"review-required"}}),TypeError,"adapters");
});
