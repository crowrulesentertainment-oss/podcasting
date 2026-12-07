import { assertEquals, assertThrows } from "jsr:@std/assert";
import { createSyncClient } from "../../prototypes/collection-sync-client.js";
import { recoverQueuedCollectionConflict } from "../../prototypes/collection-sync-recovery-client.js";

const current={collectionId:"favorites",ownerId:"alice",revision:9,showIds:["show-a","show-b"]};
const makeClient=()=>createSyncClient({ownerId:"alice",adapter:{applyOperation:async item=>({status:"conflict",snapshot:current})}});
const enqueueConflict=async(client: ReturnType<typeof makeClient>,id="old-op",type="item.add",payload: Record<string,unknown>={showId:"show-c",position:0})=>{
 client.enqueue({id,ownerId:"alice",collectionId:"favorites",type,baseRevision:8,payload});
 await client.flush("alice");
};

Deno.test("integrated recovery replaces conflicted add with a fresh pending operation",async()=>{
 const client=makeClient(); await enqueueConflict(client);
 const result=recoverQueuedCollectionConflict(client,"old-op",current,"new-op");
 if(result.status!=="rebased") throw new Error("Expected safe rebase");
 assertEquals(result.queue.status,"replacement-queued");
 const state=client.inspect();
 assertEquals(state.queue.length,1);
 assertEquals(state.queue[0].id,"new-op");
 assertEquals(state.queue[0].baseRevision,9);
 assertEquals(state.queue[0].payload,{showId:"show-c",position:2});
 assertEquals(state.queue[0].state,"pending");
 assertEquals(state.resolvedConflicts[0].operation.id,"old-op");
});

Deno.test("already-satisfied membership is removed from queue and recorded",async()=>{
 const client=makeClient(); await enqueueConflict(client,"old-op","item.add",{showId:"show-a"});
 const result=recoverQueuedCollectionConflict(client,"old-op",current,"new-op");
 assertEquals(result.status,"already_applied");
 assertEquals(client.inspect().queue.length,0);
 assertEquals(client.inspect().resolvedConflicts[0].resolution,"already_applied");
});

Deno.test("review-required reorder remains conflicted and untouched",async()=>{
 const client=makeClient(); await enqueueConflict(client,"old-op","item.reorder",{showIds:["show-b","show-a"]});
 const result=recoverQueuedCollectionConflict(client,"old-op",current,"new-op");
 assertEquals(result.status,"review_required");
 assertEquals(client.inspect().queue[0].id,"old-op");
 assertEquals(client.inspect().queue[0].state,"conflicted");
});

Deno.test("deleted collection remains quarantined for explicit handling",async()=>{
 const client=makeClient(); await enqueueConflict(client);
 const result=recoverQueuedCollectionConflict(client,"old-op",{...current,deleted:true},"new-op");
 assertEquals(result.status,"deleted");
 assertEquals(client.inspect().queue[0].id,"old-op");
});

Deno.test("recovery refuses a different account or collection",async()=>{
 const client=makeClient(); await enqueueConflict(client);
 assertThrows(()=>recoverQueuedCollectionConflict(client,"old-op",{...current,ownerId:"bob"},"new-op"),Error,"same account");
 assertThrows(()=>recoverQueuedCollectionConflict(client,"old-op",{...current,collectionId:"other"},"new-op"),Error,"same account");
 assertEquals(client.inspect().queue[0].id,"old-op");
});

Deno.test("recovery replacement rejects reused IDs and retains conflict",async()=>{
 const client=makeClient(); await enqueueConflict(client);
 assertThrows(()=>recoverQueuedCollectionConflict(client,"old-op",current,"old-op"),Error,"fresh operation ID");
 assertEquals(client.inspect().queue[0].id,"old-op");
});
