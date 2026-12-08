import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {chromium,firefox,webkit} from "playwright";

const root=process.cwd(),mime={".js":"text/javascript",".html":"text/html"};
const server=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname),file=path.resolve(root,"."+pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end("not found");return;}res.writeHead(200,{"content-type":mime[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});res.end(data);});
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port;
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002",C="10000000-0000-4000-8000-000000000003";
try{
 for(const[name,type]of [["chromium",chromium],["firefox",firefox],["webkit",webkit]]){
  const browser=await type.launch({headless:true});
  try{
   const page=await browser.newPage();
   await page.goto(base+"/supabase/tests/browser/fixture.html");
   const results=await page.evaluate(async({A,B,C})=>{
    const {createAuthenticatedPlaylistQueueRuntime}=await import("/prototypes/authenticated-playlist-queue-runtime.js");
    const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
    const makeAuth=(getUser)=>{let callback;return {client:{getUser,onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};}},emit(event,payload){callback?.(event,payload);}};};
    const store={async list({ownerId}){return [{ownerId,status:"queued"}].map(({status})=>({status}));}};
    const output={};

    // A pending initial verification must not restore identity after sign-out.
    const first=deferred(),auth1=makeAuth(()=>first.promise);
    const r1=createAuthenticatedPlaylistQueueRuntime({auth:auth1.client,queue:store});
    const starting=r1.start();auth1.emit("SIGNED_OUT",{user:{id:A}});first.resolve({data:{user:{id:A}},error:null});
    output.staleInitial=await starting;output.afterSignOut=r1.getState();

    // A slow B verification becomes stale when a newer C event arrives.
    let current=A;const bGate=deferred();let calls=0;
    const auth2=makeAuth(async()=>{calls++;if(calls===1)return {data:{user:{id:A}},error:null};if(calls===2)return bGate.promise;return {data:{user:{id:current}},error:null};});
    const r2=createAuthenticatedPlaylistQueueRuntime({auth:auth2.client,queue:store,schedule:fn=>fn()});
    await r2.start();current=B;auth2.emit("TOKEN_REFRESHED",{user:{id:A}});await Promise.resolve();await Promise.resolve();
    current=C;auth2.emit("TOKEN_REFRESHED",{user:{id:B}});bGate.resolve({data:{user:{id:B}},error:null});
    await new Promise(resolve=>setTimeout(resolve,0));await new Promise(resolve=>setTimeout(resolve,0));
    output.rapidSwitch=r2.getState();output.rapidSwitchCalls=calls;

    // Transient Auth failure locks; a later explicit event can recover.
    let fail=true,identity=A;
    const auth3=makeAuth(async()=>{if(fail)throw new Error("synthetic temporary network failure");return {data:{user:{id:identity}},error:null};});
    const r3=createAuthenticatedPlaylistQueueRuntime({auth:auth3.client,queue:store,schedule:fn=>fn()});
    const initial=await r3.start();fail=false;auth3.emit("SIGNED_IN",{user:{id:B}});
    await new Promise(resolve=>setTimeout(resolve,0));
    output.recovery={initial,state:r3.getState()};

    // A fresh runtime after reload has no inherited identity and verifies anew.
    identity=B;
    const auth4=makeAuth(async()=>({data:{user:{id:identity}},error:null}));
    const r4=createAuthenticatedPlaylistQueueRuntime({auth:auth4.client,queue:store});
    output.reload=await r4.start();output.reloadDiagnostics=await r4.diagnostics();
    return output;
   },{A,B,C});
   assert.equal(results.staleInitial.state,"stale",name+" pending initial verification is stale after sign-out");
   assert.equal(results.afterSignOut.userId,null,name+" sign-out clears prior identity");
   assert.equal(results.rapidSwitch.userId,C,name+" newest account wins rapid switches");
   assert.equal(results.rapidSwitchCalls,3,name+" serialized verification completes latest identity check");
   assert.equal(results.recovery.initial.state,"signed_out",name+" temporary auth failure locks");
   assert.equal(results.recovery.state.userId,A,name+" later verified event recovers current identity");
   assert.equal(results.reload.userId,B,name+" reload runtime independently verifies identity");
   assert.equal(results.reloadDiagnostics.total,1,name+" reload diagnostics scoped to verified identity");
   console.log("PASS "+name+": stale verification, rapid account switching, temporary Auth recovery, fresh-runtime reload");
  }finally{await browser.close();}
 }
}finally{server.close();}
