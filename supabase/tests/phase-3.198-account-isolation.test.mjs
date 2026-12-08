import {assertEquals} from "jsr:@std/assert";
import {createAuthenticatedPlaylistQueueRuntime} from "../../prototypes/authenticated-playlist-queue-runtime.js";
const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function authFor(initial=A){let user=initial,callback;return {client:{getUser:async()=>({data:{user:{id:user}},error:null}),onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};}},setUser(id){user=id;},emit(event,payload){callback?.(event,payload);}};}
function makeStore(records){return {async list({ownerId}){return records.filter(r=>r.ownerId===ownerId).map(({status})=>({status}));}};}
Deno.test("two authenticated runtimes cannot read each other's owner-scoped records",async()=>{
 const authA=authFor(A),authB=authFor(B),store=makeStore([{ownerId:A,status:"queued"},{ownerId:B,status:"acknowledged"}]);
 const a=createAuthenticatedPlaylistQueueRuntime({auth:authA.client,queue:store});
 const b=createAuthenticatedPlaylistQueueRuntime({auth:authB.client,queue:store});
 await a.start();await b.start();
 const da=await a.diagnostics(),db=await b.diagnostics();
 assertEquals([da.total,da.counts.queued,da.counts.acknowledged],[1,1,0]);
 assertEquals([db.total,db.counts.queued,db.counts.acknowledged],[1,0,1]);
});

Deno.test("account switch re-verifies owner before subsequent queue reads",async()=>{
 const auth=authFor(A),requested=[];
 const store={async list({ownerId}){requested.push(ownerId);return [{status:"queued"}];}};
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:store,schedule:fn=>fn()});
 await runtime.start();await runtime.diagnostics();
 auth.setUser(B);auth.emit("TOKEN_REFRESHED",{user:{id:A}});
 await new Promise(resolve=>setTimeout(resolve,0));
 await runtime.diagnostics();
 assertEquals(requested,[A,B]);assertEquals(runtime.getState().userId,B);
});

Deno.test("sign-out during pending diagnostics suppresses stale account data",async()=>{
 const gate=deferred(),auth=authFor(A);
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:()=>gate.promise}});
 await runtime.start();const pending=runtime.diagnostics();
 auth.emit("SIGNED_OUT",{user:{id:A}});
 gate.resolve([{status:"queued"}]);
 const result=await pending;
 assertEquals(result.state,"locked");assertEquals(result.total,0);
});

Deno.test("account switch during pending diagnostics suppresses previous owner's results",async()=>{
 const gate=deferred(),auth=authFor(A),calls=[];
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:({ownerId})=>{calls.push(ownerId);return gate.promise;}},schedule:fn=>fn()});
 await runtime.start();const pending=runtime.diagnostics();
 auth.setUser(B);auth.emit("TOKEN_REFRESHED",{user:{id:A}});
 await new Promise(resolve=>setTimeout(resolve,0));
 gate.resolve([{status:"queued"}]);
 const stale=await pending;
 assertEquals(stale.state,"locked");assertEquals(runtime.getState().userId,B);
 const current=await runtime.diagnostics();
 assertEquals(calls,[A,B]);assertEquals(current.state,"ready");
});

Deno.test("sign-out then sign-in cannot reuse the prior account binding",async()=>{
 const auth=authFor(A),runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:makeStore([{ownerId:A,status:"queued"},{ownerId:B,status:"acknowledged"}]),schedule:fn=>fn()});
 await runtime.start();assertEquals((await runtime.diagnostics()).counts.queued,1);
 auth.emit("SIGNED_OUT");assertEquals(runtime.getState(),{state:"signed_out",userId:null});
 auth.setUser(B);auth.emit("SIGNED_IN",{user:{id:A}});
 await new Promise(resolve=>setTimeout(resolve,0));
 const result=await runtime.diagnostics();
 assertEquals(runtime.getState().userId,B);assertEquals(result.counts.acknowledged,1);assertEquals(result.counts.queued,0);
});

Deno.test("verification failure after account switch leaves queue locked",async()=>{
 const auth=authFor(A),runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:makeStore([]),schedule:fn=>fn()});
 await runtime.start();auth.setUser(null);auth.emit("TOKEN_REFRESHED",{user:{id:B}});
 await new Promise(resolve=>setTimeout(resolve,0));
 assertEquals(runtime.getState(),{state:"signed_out",userId:null});
 assertEquals((await runtime.diagnostics()).state,"locked");
});
