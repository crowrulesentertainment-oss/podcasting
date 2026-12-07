import { assertEquals, assertThrows } from "jsr:@std/assert";
import { rebaseCollectionOperation } from "../../prototypes/collection-sync-recovery.js";

const snapshot=(overrides={})=>({
 collectionId:"favorites",ownerId:"alice",revision:8,showIds:["show-a","show-b"],deleted:false,...overrides,
});
const operation=(action: string,payload: Record<string, unknown>,overrides: Record<string, unknown>={})=>({
 operationId:"original-op",collectionId:"favorites",ownerId:"alice",expectedRevision:6,action,payload,...overrides,
});

Deno.test("stale add rebases against current revision and appends without disturbing current order",()=>{
 const result=rebaseCollectionOperation(operation("item.add",{showId:"show-c",position:1}),snapshot(),"rebased-add");
 assertEquals(result.status,"rebased");
 assertEquals(result.operation.expectedRevision,8);
 assertEquals(result.operation.operationId,"rebased-add");
 assertEquals(result.operation.payload,{showId:"show-c",position:2});
 assertEquals(snapshot().showIds,["show-a","show-b"]);
});

Deno.test("add already present in server snapshot is treated as fulfilled, not duplicated",()=>{
 assertEquals(rebaseCollectionOperation(operation("item.add",{showId:"show-a"}),snapshot(),"rebased-add"),
  {status:"already_applied",revision:8});
});

Deno.test("stale remove rebases when membership still exists",()=>{
 const result=rebaseCollectionOperation(operation("item.remove",{showId:"show-a"}),snapshot(),"rebased-remove");
 assertEquals(result.status,"rebased");
 assertEquals(result.operation.expectedRevision,8);
 assertEquals(result.operation.payload,{showId:"show-a"});
});

Deno.test("remove already absent from server snapshot is treated as fulfilled",()=>{
 assertEquals(rebaseCollectionOperation(operation("item.remove",{showId:"show-z"}),snapshot(),"rebased-remove"),
  {status:"already_applied",revision:8});
});

Deno.test("whole-list reorder requires explicit review instead of automatic merge",()=>{
 const result=rebaseCollectionOperation(operation("item.reorder",{showIds:["show-b","show-a"]}),snapshot(),"rebased-order");
 assertEquals(result.status,"review_required");
 assertEquals(result.current.showIds,["show-a","show-b"]);
 assertEquals(result.originalOperation.operationId,"original-op");
});

Deno.test("rename and delete also require explicit review",()=>{
 assertEquals(rebaseCollectionOperation(operation("collection.rename",{name:"New"}),snapshot(),"new-name").status,"review_required");
 assertEquals(rebaseCollectionOperation(operation("collection.delete",{}),snapshot(),"new-delete").status,"review_required");
});

Deno.test("cross-account or cross-collection snapshots are rejected",()=>{
 assertThrows(()=>rebaseCollectionOperation(operation("item.add",{showId:"x"}),snapshot({ownerId:"bob"}),"new-op"),Error,"same account");
 assertThrows(()=>rebaseCollectionOperation(operation("item.add",{showId:"x"}),snapshot({collectionId:"other"}),"new-op"),Error,"same account");
});

Deno.test("deleted collections cannot accept rebased offline work",()=>{
 assertEquals(rebaseCollectionOperation(operation("item.add",{showId:"x"}),snapshot({deleted:true}),"new-op"),
  {status:"deleted",revision:8});
});

Deno.test("rebase requires a fresh operation ID to preserve the server idempotency ledger",()=>{
 assertThrows(()=>rebaseCollectionOperation(operation("item.add",{showId:"x"}),snapshot(),"original-op"),Error,"fresh operation ID");
});

Deno.test("malformed snapshots and unknown actions fail closed",()=>{
 assertThrows(()=>rebaseCollectionOperation(operation("item.add",{showId:"x"}),snapshot({showIds:["x","x"]}),"new-op"),TypeError,"invalid");
 assertThrows(()=>rebaseCollectionOperation(operation("unknown",{}),snapshot(),"new-op"),Error,"cannot be automatically rebased");
});
