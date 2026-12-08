import { assertEquals, assertThrows } from "jsr:@std/assert";
import { createSyncClient } from "../../prototypes/collection-sync-client.js";

const op=(id: string,ownerId: string="alice")=>({id,ownerId,collectionId:"c1",type:"upsert",baseRevision:2,payload:{name:"Weekend"}});

Deno.test("enqueue is idempotent and scoped to the configured account",()=>{
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async()=>({status:"acknowledged"})}});
 assertEquals(client.enqueue(op("op-1")),true);
 assertEquals(client.enqueue(op("op-1")),false);
 assertThrows(()=>client.enqueue(op("op-2","bob")),Error,"different account");
 assertEquals(client.inspect().queue.length,1);
});

Deno.test("only a matching server acknowledgement removes queued work",async()=>{
 const seen: string[]=[];
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async (item: {id: string})=>{seen.push(item.id);return {status:"acknowledged",operationId:item.id,revision:3};}}});
 client.enqueue(op("op-ack"));
 const result=await client.flush("alice");
 assertEquals(result.processed,1);
 assertEquals(client.inspect().queue.length,0);
 assertEquals(seen,["op-ack"]);
});

Deno.test("transient failure is retained with bounded exponential retry metadata",async()=>{
 let clock=1000;
 const client=createSyncClient({ownerId:"alice",retryPolicy:{baseDelayMs:500,maxDelayMs:1200,maxAttempts:5},now:()=>clock,random:()=>0.5,adapter:{applyOperation:async()=>({status:"retryable",reason:"offline"})}});
 client.enqueue(op("op-offline"));
 await client.flush("alice");
 const item=client.inspect().queue[0];
 assertEquals(item.state,"pending");
 assertEquals(item.attempts,1);
 assertEquals(item.nextDelayMs,500);
 clock+=500;
 await client.flush("alice");
 assertEquals(client.inspect().queue[0].nextDelayMs,1000);
 clock+=1000;
 await client.flush("alice");
 assertEquals(client.inspect().queue[0].nextDelayMs,1200);
});

Deno.test("optimistic concurrency conflict remains queued for explicit review",async()=>{
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async()=>({status:"conflict",snapshot:{revision:9,name:"Remote"}})}});
 client.enqueue(op("op-conflict"));
 const result=await client.flush("alice");
 assertEquals(result.pending,1);
 assertEquals(client.inspect().queue[0].state,"conflicted");
 assertEquals(client.inspect().queue[0].conflict.revision,9);
});

Deno.test("account mismatch pauses before any adapter call",async()=>{
 let calls=0;
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async()=>{calls++;return {status:"acknowledged"};}}});
 client.enqueue(op("op-private"));
 const result=await client.flush("bob");
 assertEquals(result.state,"account-mismatch");
 assertEquals(calls,0);
 assertEquals(client.inspect().queue.length,1);
});

Deno.test("account switch quarantines old queue and cannot resume under another user",()=>{
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async()=>({status:"acknowledged"})}});
 client.enqueue(op("op-private"));
 assertEquals(client.switchAccount("bob"),{state:"account-switch-required",pendingOwnerId:"alice",pending:1,nextOwnerId:"bob"});
 assertThrows(()=>client.resume("bob"),Error,"different account");
 assertEquals(client.inspect().paused,true);
 assertEquals(client.inspect().queue[0].ownerId,"alice");
});

Deno.test("wrong operation acknowledgement does not discard the item",async()=>{
 const client=createSyncClient({ownerId:"alice",adapter:{applyOperation:async()=>({status:"acknowledged",operationId:"some-other-op"})}});
 client.enqueue(op("op-safe"));
 await client.flush("alice");
 assertEquals(client.inspect().queue.length,1);
 assertEquals(client.inspect().queue[0].state,"failed");
});
