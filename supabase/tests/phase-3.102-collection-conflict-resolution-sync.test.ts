import { assertEquals, assertThrows } from "jsr:@std/assert";
import { createSyncClient } from "../../prototypes/collection-sync-client.js";
import { beginVisualConflictReview } from "../../prototypes/collection-conflict-resolution.js";
import { confirmVisualResolutionPlan, prepareVisualResolutionPlan } from "../../prototypes/collection-conflict-resolution-sync.js";

const server={collectionId:"favorites",ownerId:"alice",revision:12,showIds:["a","b","c"]};
const local={collectionId:"favorites",ownerId:"alice",revision:11,showIds:["c","a","d"]};
const review=()=>beginVisualConflictReview({server,local});
const makeClient=(type="item.reorder")=>createSyncClient({ownerId:"alice",adapter:{applyOperation:async()=>({status:"conflict",snapshot:server})}});
async function conflictedClient(type="item.reorder"){
 const client=makeClient(type);
 client.enqueue({id:"old-conflict",ownerId:"alice",collectionId:"favorites",type,baseRevision:11,payload:{showIds:["c","a","d"]}});
 await client.flush("alice");
 return client;
}

Deno.test("plan translates keep-local into sequential supported membership operations",()=>{
 const plan=prepareVisualResolutionPlan(review(),"keep-local");
 assertEquals(plan.status,"confirmation-required");
 assertEquals(plan.operationCount,3);
 assertEquals(plan.steps,[
  {action:"item.remove",baseRevision:12,payload:{showId:"b"}},
  {action:"item.add",baseRevision:13,payload:{showId:"d",position:2}},
  {action:"item.reorder",baseRevision:14,payload:{showIds:["c","a","d"]}},
 ]);
 assertEquals(server.showIds,["a","b","c"]);
 assertEquals(local.showIds,["c","a","d"]);
});

Deno.test("merge membership plan adds local-only items without removing server items",()=>{
 const plan=prepareVisualResolutionPlan(review(),"merge-memberships");
 assertEquals(plan.steps,[{action:"item.add",baseRevision:12,payload:{showId:"d",position:3}}]);
});

Deno.test("keep-server plan requires confirmation but creates no write operations",()=>{
 const plan=prepareVisualResolutionPlan(review(),"keep-server");
 assertEquals(plan.steps,[]);
 assertEquals(plan.operationCount,0);
});

Deno.test("confirmation atomically replaces original conflict with fresh sequential operations",async()=>{
 const client=await conflictedClient();
 const plan=prepareVisualResolutionPlan(review(),"keep-local");
 const result=confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:server,operationIds:["resolve-1","resolve-2","resolve-3"]});
 assertEquals(result.status,"confirmed-and-queued");
 assertEquals(result.operationIds,["resolve-1","resolve-2","resolve-3"]);
 const state=client.inspect();
 assertEquals(state.queue.map(x=>x.id),["resolve-1","resolve-2","resolve-3"]);
 assertEquals(state.queue.map(x=>x.baseRevision),[12,13,14]);
 assertEquals(state.queue.map(x=>x.type),["item.remove","item.add","item.reorder"]);
 assertEquals(state.resolvedConflicts[0].operation.id,"old-conflict");
 assertEquals(state.resolvedConflicts[0].replacementIds,["resolve-1","resolve-2","resolve-3"]);
});

Deno.test("keep-server confirmation discards only the reviewed conflicted operation",async()=>{
 const client=await conflictedClient();
 const plan=prepareVisualResolutionPlan(review(),"keep-server");
 const result=confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:server,operationIds:[]});
 assertEquals(result.status,"confirmed-no-change");
 assertEquals(client.inspect().queue.length,0);
 assertEquals(client.inspect().resolvedConflicts[0].resolution,"user_kept_server");
});

Deno.test("stale server snapshot prevents confirmation without changing queue",async()=>{
 const client=await conflictedClient();
 const plan=prepareVisualResolutionPlan(review(),"keep-local");
 assertThrows(()=>confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:{...server,revision:13},operationIds:["r1","r2","r3"]}),Error,"changed after preview");
 assertEquals(client.inspect().queue[0].id,"old-conflict");
});

Deno.test("fresh IDs are mandatory and rejected plans leave original conflict intact",async()=>{
 const client=await conflictedClient();
 const plan=prepareVisualResolutionPlan(review(),"keep-local");
 assertThrows(()=>confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:server,operationIds:["r1","r1","r3"]}),Error,"fresh unique");
 assertThrows(()=>confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:server,operationIds:["old-conflict","r2","r3"]}),Error,"fresh unique");
 assertEquals(client.inspect().queue[0].id,"old-conflict");
});

Deno.test("account and collection isolation are enforced at confirmation",async()=>{
 const client=await conflictedClient();
 const plan=prepareVisualResolutionPlan(review(),"keep-local");
 assertThrows(()=>confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:{...server,ownerId:"bob"},operationIds:["r1","r2","r3"]}),Error,"same account");
 assertThrows(()=>confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:{...server,collectionId:"other"},operationIds:["r1","r2","r3"]}),Error,"same account");
 assertEquals(client.inspect().queue[0].id,"old-conflict");
});

Deno.test("rename and delete operations cannot be silently converted into membership changes",async()=>{
 const client=await conflictedClient("collection.rename");
 const plan=prepareVisualResolutionPlan(review(),"keep-local");
 assertThrows(()=>confirmVisualResolutionPlan({client,conflictedOperationId:"old-conflict",plan,currentServerSnapshot:server,operationIds:["r1","r2","r3"]}),Error,"Only membership");
 assertEquals(client.inspect().queue[0].id,"old-conflict");
});

Deno.test("a conflict blocks later queued operations and is not retried implicitly",async()=>{
 const calls:string[]=[];
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async item=>{
  calls.push(item.id);
  return item.id==="first"
   ? {status:"conflict",snapshot:server}
   : {status:"acknowledged",operationId:item.id,revision:13};
 }}});
 client.enqueue({id:"first",ownerId:"alice",collectionId:"favorites",type:"item.add",baseRevision:11,payload:{showId:"x",position:0}});
 client.enqueue({id:"second",ownerId:"alice",collectionId:"favorites",type:"item.add",baseRevision:12,payload:{showId:"y",position:1}});
 await client.flush("alice");
 assertEquals(calls,["first"]);
 assertEquals(client.inspect().queue.map(item=>item.state),["conflicted","pending"]);
 await client.flush("alice");
 assertEquals(calls,["first"]);
 assertEquals(client.inspect().queue.map(item=>item.id),["first","second"]);
});
