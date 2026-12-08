import {assertEquals,assertNotEquals} from "jsr:@std/assert";
import {createAuthenticatedPlaylistQueueRuntime} from "../../prototypes/authenticated-playlist-queue-runtime.js";
const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";
function authFor(user=A){let callback;return {client:{getUser:async()=>({data:{user:{id:user}},error:null}),onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};}},emit:(event,session)=>callback?.(event,session)};}

Deno.test("public facade exposes no identity-binding capability or raw lifecycle",async()=>{
 const auth=authFor();const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]}});
 assertEquals("bindVerifiedAccount" in runtime,false);
 assertEquals("bindFromVerifiedAuth" in runtime,false);
 assertEquals("lifecycle" in runtime,false);
 assertEquals("auth" in runtime,false);
 await runtime.start();assertEquals(runtime.getState(),{state:"verified",userId:A});
});

Deno.test("caller cannot forge identity by supplying verified true or arbitrary UUID",async()=>{
 const auth=authFor();const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]}});
 const before=await runtime.start();
 try{runtime.bindVerifiedAccount?.({userId:B,verified:true});}catch{}
 try{runtime.bindFromVerifiedAuth?.(B);}catch{}
 assertEquals(runtime.getState(),before);
});

Deno.test("only getUser identity establishes owner; callback payload is ignored",async()=>{
 const auth=authFor(A);const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]},schedule:fn=>fn()});
 await runtime.start();auth.emit("TOKEN_REFRESHED",{user:{id:B}});
 await new Promise(resolve=>setTimeout(resolve,0));
 assertEquals(runtime.getState().userId,A);
});

Deno.test("sign-out immediately clears verified identity",async()=>{
 const auth=authFor();const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]}});
 await runtime.start();auth.emit("SIGNED_OUT",{user:{id:A}});
 assertEquals(runtime.getState(),{state:"signed_out",userId:null});
});

Deno.test("verification error and malformed identity fail closed",async()=>{
 const auth=authFor();auth.client.getUser=async()=>({data:{user:{id:"spoof"}},error:null});
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]}});
 assertEquals((await runtime.start()).state,"signed_out");
 assertEquals(runtime.getState(),{state:"signed_out",userId:null});
});

Deno.test("synchronization remains disabled by default after verified identity",async()=>{
 const auth=authFor();const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]}});
 await runtime.start();assertEquals(runtime.canSynchronize(),false);
});

Deno.test("diagnostics are owner-scoped and do not return session material",async()=>{
 let owner=null;const auth=authFor();
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async({ownerId})=>{owner=ownerId;return [{status:"queued"}];}},featureEnabled:false});
 await runtime.start();const d=await runtime.diagnostics();
 assertEquals(owner,A);assertEquals(d.total,1);assertEquals("access_token" in d,false);assertEquals("refresh_token" in d,false);
});

Deno.test("stop clears identity and unsubscribes",async()=>{
 let unsubscribed=false;const auth=authFor();auth.client.onAuthStateChange=fn=>({data:{subscription:{unsubscribe(){unsubscribed=true;}}}});
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:auth.client,queue:{list:async()=>[]}});
 await runtime.start();runtime.stop();assertEquals(unsubscribed,true);assertEquals(runtime.getState(),{state:"stopped",userId:null});
});

Deno.test("factory rejects missing or unsafe dependencies",()=>{
 let failed=0;
 for(const options of [{},{auth:{getUser(){}},queue:{list(){}}},{auth:{getUser(){},onAuthStateChange(){}},queue:{}}]){
  try{createAuthenticatedPlaylistQueueRuntime(options);}catch{failed++;}
 }
 assertEquals(failed,3);
});
