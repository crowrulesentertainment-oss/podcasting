import {assertEquals,assertRejects} from "jsr:@std/assert";
import {createSupabaseQueueIdentityBridge} from "../../prototypes/supabase-queue-identity-bridge.js";

const USER="10000000-0000-4000-8000-000000000001";
const OTHER="10000000-0000-4000-8000-000000000002";
function fixture(){
 let callback=null,scheduled=[],user={id:USER},error=null,unsubscribed=false,reads=0;
 const calls=[];
 const lifecycle={
  bound:null,locked:true,
  async bindVerifiedAccount(value){calls.push(["bind",value]);this.bound=value.userId;this.locked=false;},
  signOut(){calls.push(["lock"]);this.bound=null;this.locked=true;}
 };
 const auth={
  onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){unsubscribed=true;}}}};},
  async getUser(){reads++;return error?{data:{user:null},error}:{data:{user},error:null};}
 };
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle,schedule:fn=>scheduled.push(fn)});
 return {bridge,lifecycle,calls,scheduled,emit:(event,session)=>callback?.(event,session),setUser:value=>user=value,setError:value=>error=value,getReads:()=>reads,unsubscribed:()=>unsubscribed};
}
Deno.test("initial identity comes only from auth.getUser, never a supplied session object",async()=>{
 const f=fixture();const result=await f.bridge.start();
 assertEquals(result,{state:"verified",userId:USER});assertEquals(f.lifecycle.bound,USER);
 assertEquals(f.calls.filter(x=>x[0]==="bind").length,1);
});
Deno.test("failed, missing, or malformed verified user leaves lifecycle locked",async()=>{
 for(const kind of ["error","missing","malformed"]){
  const f=fixture();
  if(kind==="error")f.setError(new Error("verification failed"));
  if(kind==="missing")f.setUser(null);
  if(kind==="malformed")f.setUser({id:"not-a-uuid"});
  assertEquals((await f.bridge.start()).state,"signed_out");
  assertEquals(f.lifecycle.locked,true);
 }
});
Deno.test("auth event session payload is ignored and verification is deferred",async()=>{
 const f=fixture();await f.bridge.start();f.setUser({id:OTHER});
 f.emit("TOKEN_REFRESHED",{user:{id:USER},access_token:"must-not-be-read"});
 assertEquals(f.lifecycle.bound,null);assertEquals(f.scheduled.length,1);
 f.scheduled.shift()();
 await new Promise(resolve=>setTimeout(resolve,0));
 assertEquals(f.lifecycle.bound,OTHER);assertEquals(f.bridge.getState(),{state:"verified",userId:OTHER});
});
Deno.test("sign-out locks immediately and invalidates scheduled verification",async()=>{
 const f=fixture();await f.bridge.start();f.emit("SIGNED_IN",{user:{id:OTHER}});
 f.emit("SIGNED_OUT",{user:{id:USER}});
 assertEquals(f.lifecycle.locked,true);assertEquals(f.bridge.getState(),{state:"signed_out",userId:null});
 f.scheduled.shift()();await new Promise(resolve=>setTimeout(resolve,0));
 assertEquals(f.lifecycle.bound,null);
});
Deno.test("older verification response cannot overwrite a newer auth generation",async()=>{
 let resolveFirst;
 let calls=0;
 const lifecycle={bound:null,async bindVerifiedAccount({userId}){this.bound=userId;},signOut(){this.bound=null;}};
 const auth={onAuthStateChange(fn){this.callback=fn;return {data:{subscription:{unsubscribe(){}}}};},getUser(){calls++;if(calls===1)return new Promise(resolve=>{resolveFirst=resolve;});return Promise.resolve({data:{user:{id:OTHER}},error:null});}};
 const scheduled=[];
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle,schedule:fn=>scheduled.push(fn)});
 const first=bridge.start();auth.callback("TOKEN_REFRESHED",{user:{id:USER}});
 scheduled.shift()();await new Promise(resolve=>setTimeout(resolve,0));
 resolveFirst({data:{user:{id:USER}},error:null});await first;await new Promise(resolve=>setTimeout(resolve,0));
 assertEquals(lifecycle.bound,OTHER);
});
Deno.test("stop unsubscribes and prevents later auth events from rebinding",async()=>{
 const f=fixture();await f.bridge.start();f.bridge.stop();assertEquals(f.unsubscribed(),true);
 f.emit("SIGNED_IN",{user:{id:OTHER}});assertEquals(f.lifecycle.bound,null);
 assertEquals(f.bridge.getState(),{state:"stopped",userId:null});
});
Deno.test("bridge never returns or stores a session token",async()=>{
 const f=fixture();const result=await f.bridge.start();
 assertEquals(Object.keys(result).sort(),["state","userId"]);
 assertEquals(Object.keys(f.bridge.getState()).sort(),["state","userId"]);
 assertEquals(JSON.stringify(f.calls).includes("access_token"),false);
});
