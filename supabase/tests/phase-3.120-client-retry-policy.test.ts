import { assertEquals, assertThrows } from "jsr:@std/assert";
import { createSyncClient } from "../../prototypes/collection-sync-client.js";

const op={id:"retry-op-1",ownerId:"alice",collectionId:"favorites",type:"item.add",baseRevision:1,payload:{show_id:"show-a",position:0}};
Deno.test("retry backoff is bounded and prevents attempts before the due time",async()=>{
 let now=1000; let calls=0;
 const client=createSyncClient({ownerId:"alice",adapter:{async applyOperation(){calls++;return {status:"retryable",reason:"offline"};}},retryPolicy:{baseDelayMs:1000,maxDelayMs:2500,maxAttempts:3},now:()=>now,random:()=>0.5});
 client.enqueue(op);
 const first=await client.flush("alice");
 assertEquals(first.state,"complete");
 assertEquals(calls,1);
 let item=client.inspect().queue[0];
 assertEquals(item.nextDelayMs,1000);
 assertEquals(item.nextAttemptAt,2000);
 now=1999;
 const early=await client.flush("alice");
 assertEquals(early.state,"waiting");
 assertEquals(calls,1);
 now=2000;
 await client.flush("alice");
 assertEquals(calls,2);
 item=client.inspect().queue[0];
 assertEquals(item.nextDelayMs,2000);
 assertEquals(item.nextAttemptAt,4000);
 now=4000;
 await client.flush("alice");
 item=client.inspect().queue[0];
 assertEquals(item.state,"failed");
 assertEquals(item.failureKind,"retry_exhausted");
 assertEquals(item.attempts,3);
 assertEquals(item.nextDelayMs,2500);
});
Deno.test("manual retry after exhaustion preserves operation ID and resets bounded attempts",async()=>{
 let calls=0;
 const client=createSyncClient({ownerId:"alice",adapter:{async applyOperation(item){calls++;return calls===1?{status:"retryable",reason:"timeout"}:{status:"acknowledged",operationId:item.id,revision:2};}},retryPolicy:{baseDelayMs:1,maxDelayMs:1,maxAttempts:1},now:()=>5000,random:()=>0.5});
 client.enqueue(op);
 await client.flush("alice");
 assertEquals(client.inspect().queue[0].failureKind,"retry_exhausted");
 assertThrows(()=>client.retryFailed("not-this-op"),Error,"exhausted retryable");
 const retry=client.retryFailed(op.id);
 assertEquals(retry,{status:"retry-queued",operationId:op.id,preservedIdempotencyKey:true});
 assertEquals(client.inspect().queue[0].id,op.id);
 assertEquals(client.inspect().queue[0].attempts,0);
 await client.flush("alice");
 assertEquals(client.inspect().queue.length,0);
 assertEquals(calls,2);
});
Deno.test("permanent failures and conflicts cannot be retried through transient retry control",async()=>{
 const permanent=createSyncClient({ownerId:"alice",adapter:{async applyOperation(){return {status:"permanent",code:"invalid"};}}});
 permanent.enqueue(op); await permanent.flush("alice");
 assertEquals(permanent.inspect().queue[0].failureKind,"permanent");
 assertThrows(()=>permanent.retryFailed(op.id),Error,"exhausted retryable");
 const conflict=createSyncClient({ownerId:"alice",adapter:{async applyOperation(){return {status:"conflict",snapshot:{revision:2,showIds:[]}};}}});
 conflict.enqueue(op); await conflict.flush("alice");
 assertThrows(()=>conflict.retryFailed(op.id),Error,"exhausted retryable");
});
Deno.test("server retry-after hint is capped by the configured maximum",async()=>{
 const client=createSyncClient({ownerId:"alice",adapter:{async applyOperation(){return {status:"retryable",reason:"busy",retryAfterMs:90000};}},retryPolicy:{baseDelayMs:100,maxDelayMs:500,maxAttempts:2},now:()=>100,random:()=>0.5});
 client.enqueue(op); await client.flush("alice");
 assertEquals(client.inspect().queue[0].nextDelayMs,500);
 assertEquals(client.inspect().queue[0].nextAttemptAt,600);
});
Deno.test("restored legacy snapshots receive a safe immediate retry deadline",()=>{
 const client=createSyncClient({ownerId:"alice",adapter:{async applyOperation(){return {status:"retryable"};}}});
 const snapshot={ownerId:"alice",paused:false,queue:[{...op,attempts:1,nextDelayMs:1000,state:"pending"}],acknowledged:[],resolvedConflicts:[]};
 client.restore(snapshot);
 assertEquals(client.inspect().queue[0].nextAttemptAt,0);
});
