import {assertEquals} from "jsr:@std/assert";
import {createSupabaseQueueIdentityBridge} from "../../prototypes/supabase-queue-identity-bridge.js";
import {createPlaylistQueueLifecycle} from "../../prototypes/playlist-queue-lifecycle.js";

const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
Deno.test("partially mutating bind that rejects after sign-out cannot leave identity bound",async()=>{
 const gate=deferred();let callback;
 const lifecycle={user:null,locked:true,async bindVerifiedAccount({userId}){this.user=userId;this.locked=false;await gate.promise;throw new Error("bind persistence failed");},signOut(){this.user=null;this.locked=true;}};
 const auth={onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};},getUser:async()=>({data:{user:{id:A}},error:null})};
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle,schedule:fn=>setTimeout(fn,0)});
 const start=bridge.start();
 await new Promise(resolve=>setTimeout(resolve,0));
 assertEquals(lifecycle.user,A);
 callback("SIGNED_OUT",{user:{id:A}});
 assertEquals(lifecycle.user,null);
 gate.resolve();await start;
 assertEquals(lifecycle.user,null);assertEquals(lifecycle.locked,true);
 assertEquals(bridge.getState(),{state:"signed_out",userId:null});
});
Deno.test("a bind rejection for the current generation fails closed",async()=>{
 const lifecycle={user:null,locked:true,async bindVerifiedAccount({userId}){this.user=userId;this.locked=false;throw new Error("bind failed");},signOut(){this.user=null;this.locked=true;}};
 const auth={onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},getUser:async()=>({data:{user:{id:A}},error:null})};
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle});
 assertEquals((await bridge.start()).state,"signed_out");
 assertEquals(lifecycle.user,null);assertEquals(lifecycle.locked,true);
 assertEquals(bridge.getState(),{state:"signed_out",userId:null});
});
Deno.test("malformed lifecycle dependency fails construction rather than weakening the bridge",()=>{
 let threw=false;try{createSupabaseQueueIdentityBridge({auth:{getUser(){},onAuthStateChange(){}},lifecycle:{signOut(){}}});}catch{threw=true;}
 assertEquals(threw,true);
});
Deno.test("queue lifecycle rejects unverified and malformed caller identity",async()=>{
 const lifecycle=createPlaylistQueueLifecycle({queue:{list:async()=>[]},featureEnabled:false});
 let rejected=0;
 for(const input of [{userId:A,verified:false},{userId:"spoof",verified:true},{userId:B,verified:1}]){
  try{await lifecycle.bindVerifiedAccount(input);}catch{rejected++;}
 }
 assertEquals(rejected,3);assertEquals(lifecycle.getAccountState(),{state:"signed_out"});
 assertEquals(lifecycle.canSynchronize(),false);
});
Deno.test("feature gate remains disabled even after a valid internal identity bind",async()=>{
 const lifecycle=createPlaylistQueueLifecycle({queue:{list:async()=>[]},featureEnabled:false});
 await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 assertEquals(lifecycle.getAccountState(),{state:"bound",userId:A});
 assertEquals(lifecycle.canSynchronize(),false);
 let blocked=false;try{lifecycle.assertCanSynchronize();}catch{blocked=true;}
 assertEquals(blocked,true);
});
