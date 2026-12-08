import {assertEquals} from "jsr:@std/assert";
import {createSupabaseQueueIdentityBridge} from "../../prototypes/supabase-queue-identity-bridge.js";

const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function tab(initialUser=A){
 let callback=null,scheduled=[],user=initialUser?{id:initialUser}:null,error=null,unsubscribed=false,reads=0;
 const lifecycle={user:null,locked:true,async bindVerifiedAccount({userId}){this.user=userId;this.locked=false;},signOut(){this.user=null;this.locked=true;}};
 const auth={
  onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){unsubscribed=true;}}}};},
  async getUser(){reads++;if(error)return {data:{user:null},error};return {data:{user},error:null};}
 };
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle,schedule:fn=>scheduled.push(fn)});
 return {bridge,lifecycle,emit:event=>callback?.(event,{user:user?{id:user.id}:null}),setUser:id=>user=id?{id}:null,setError:e=>error=e,run:async()=>{const fn=scheduled.shift();if(fn){fn();await new Promise(resolve=>setTimeout(resolve,0));}},reads:()=>reads,unsubscribed:()=>unsubscribed};
}
Deno.test("expired or revoked session returns no user and locks the queue",async()=>{
 const t=tab();await t.bridge.start();t.setUser(null);t.emit("SIGNED_OUT");
 assertEquals(t.lifecycle.locked,true);assertEquals(t.bridge.getState(),{state:"signed_out",userId:null});
});
Deno.test("token refresh verifies current identity instead of trusting event payload",async()=>{
 const t=tab();await t.bridge.start();t.setUser(B);t.emit("TOKEN_REFRESHED");assertEquals(t.lifecycle.locked,true);
 await t.run();assertEquals(t.bridge.getState(),{state:"verified",userId:B});
});
Deno.test("two tabs maintain independent lifecycle bindings and both lock on sign-out event",async()=>{
 const one=tab(A),two=tab(A);await one.bridge.start();await two.bridge.start();
 assertEquals(one.lifecycle.user,A);assertEquals(two.lifecycle.user,A);
 one.emit("SIGNED_OUT");two.emit("SIGNED_OUT");
 assertEquals(one.lifecycle.locked,true);assertEquals(two.lifecycle.locked,true);
});
Deno.test("network failure during getUser fails closed and a later auth event can recover",async()=>{
 const t=tab();t.setError(new Error("offline"));
 assertEquals((await t.bridge.start()).state,"signed_out");assertEquals(t.lifecycle.locked,true);
 t.setError(null);t.setUser(B);t.emit("SIGNED_IN");await t.run();
 assertEquals(t.bridge.getState(),{state:"verified",userId:B});
});
Deno.test("sign-out while getUser is pending prevents late identity binding",async()=>{
 const pending=deferred();let callback;
 const lifecycle={user:null,locked:true,async bindVerifiedAccount({userId}){this.user=userId;this.locked=false;},signOut(){this.user=null;this.locked=true;}};
 const auth={onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};},getUser:()=>pending.promise};
 const t=createSupabaseQueueIdentityBridge({auth,lifecycle,schedule:fn=>setTimeout(fn,0)});
 const start=t.start();await Promise.resolve();callback("SIGNED_OUT",{user:{id:A}});
 pending.resolve({data:{user:{id:A}},error:null});await start;
 assertEquals(lifecycle.user,null);assertEquals(lifecycle.locked,true);
});
Deno.test("reload creates a fresh bridge and re-verifies without trusting persisted identity",async()=>{
 const first=tab(A);await first.bridge.start();first.bridge.stop();
 const reloaded=tab(B);assertEquals(reloaded.bridge.getState(),{state:"stopped",userId:null});
 assertEquals((await reloaded.bridge.start()).userId,B);
});
Deno.test("auth error during token refresh never preserves previous account binding",async()=>{
 const t=tab(A);await t.bridge.start();t.setError(new Error("refresh rejected"));t.emit("TOKEN_REFRESHED");await t.run();
 assertEquals(t.lifecycle.locked,true);assertEquals(t.bridge.getState(),{state:"signed_out",userId:null});
});
Deno.test("a newer account generation wins when auth events arrive rapidly",async()=>{
 const t=tab(A);await t.bridge.start();t.setUser(B);t.emit("SIGNED_IN");t.setUser(A);t.emit("TOKEN_REFRESHED");
 await t.run();await t.run();
 assertEquals(t.bridge.getState(),{state:"verified",userId:A});
});
