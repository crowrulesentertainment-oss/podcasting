import { assertEquals, assertRejects } from "jsr:@std/assert";
import { createPersistentSyncClient } from "../../prototypes/collection-sync-indexeddb.js";

function testLocks(){
 return {async request(_name: string,_options: {ifAvailable: boolean},callback: (lock: object|null)=>Promise<any>){return callback({});}};
}

function memoryStore(){
 const records=new Map();
 return {
  async load(ownerId: string){return records.has(ownerId)?structuredClone(records.get(ownerId)):null;},
  async save(ownerId: string,snapshot: any){
   if(snapshot.ownerId!==ownerId)throw new Error("account mismatch");
   records.set(ownerId,structuredClone(snapshot));
  },
  async remove(ownerId: string){records.delete(ownerId);},
  records,
 };
}
const operation=(id: string,ownerId="alice")=>({id,ownerId,collectionId:"favorites",type:"item.add",baseRevision:1,payload:{showId:"show-"+id,position:0}});

Deno.test("pending operations survive client recreation and restore only for their owner",async()=>{
 const store=memoryStore();
 const first=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async()=>({status:"retryable",reason:"offline"})}});
 await first.enqueue(operation("op-1"));
 const restarted=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async()=>({status:"acknowledged",operationId:"op-1",revision:2})}});
 const restored=await restarted.restore("alice");
 assertEquals(restored.status,"restored");
 assertEquals(restarted.client.inspect().queue.map(x=>x.id),["op-1"]);
 const result=await restarted.flush("alice");
 assertEquals(result.processed,1);
 assertEquals(restarted.client.inspect().queue,[]);
 assertEquals(restarted.client.inspect().acknowledged,["op-1"]);
 const bob=createPersistentSyncClient({ownerId:"bob",store,locks:testLocks(),adapter:{applyOperation:async()=>({status:"acknowledged"})}});
 assertEquals((await bob.restore("bob")).status,"empty");
});

Deno.test("interrupted sending operation is recovered as pending with same idempotency key",async()=>{
 const store=memoryStore();
 await store.save("alice",{ownerId:"alice",paused:false,queue:[{...operation("inflight"),attempts:0,nextDelayMs:0,state:"sending"}],acknowledged:[],resolvedConflicts:[]});
 const client=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async(item: any)=>({status:"acknowledged",operationId:item.id,revision:2})}});
 await client.restore("alice");
 assertEquals(client.client.inspect().queue[0].state,"pending");
 const result=await client.flush("alice");
 assertEquals(result.processed,1);
 assertEquals(client.client.inspect().acknowledged,["inflight"]);
});

Deno.test("conflicted queue and resolution history survive restart without auto retry",async()=>{
 const store=memoryStore();
 const original=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async()=>({status:"conflict",snapshot:{revision:2}})}});
 await original.enqueue(operation("conflict"));
 await original.flush("alice");
 assertEquals(original.client.inspect().queue[0].state,"conflicted");
 const calls:string[]=[];
 const restarted=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async (item: any)=>{calls.push(item.id);return {status:"acknowledged",operationId:item.id,revision:3};}}});
 await restarted.restore("alice");
 await restarted.flush("alice");
 assertEquals(calls,[]);
 assertEquals(restarted.client.inspect().queue[0].state,"conflicted");
});

Deno.test("persisted state with another account or malformed queue is rejected",async()=>{
 const store=memoryStore();
 store.records.set("alice",{ownerId:"bob",paused:false,queue:[],acknowledged:[],resolvedConflicts:[]});
 const client=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async()=>({status:"retryable"})}});
 assertEquals((await client.restore("alice")).status,"recovery-required");
 await store.save("alice",{ownerId:"alice",paused:false,queue:[{...operation("wrong","bob"),attempts:0,nextDelayMs:0,state:"pending"}],acknowledged:[],resolvedConflicts:[]});
 assertEquals((await client.restore("alice")).status,"recovery-required");
});

Deno.test("queue snapshot is persisted before request so interrupted request remains retryable",async()=>{
 const store=memoryStore();
 const client=createPersistentSyncClient({ownerId:"alice",store,locks:testLocks(),adapter:{applyOperation:async()=>{throw new Error("simulated disconnect");}}});
 await client.enqueue(operation("retry-me"));
 await client.flush("alice");
 const persisted=await store.load("alice");
 assertEquals(persisted.queue[0].id,"retry-me");
 assertEquals(persisted.queue[0].attempts,1);
 assertEquals(persisted.queue[0].state,"pending");
});

Deno.test("storage cannot save a snapshot under a different account key",async()=>{
 const store=memoryStore();
 await assertRejects(()=>store.save("bob",{ownerId:"alice",queue:[],acknowledged:[],resolvedConflicts:[],paused:false}),Error,"account mismatch");
});
