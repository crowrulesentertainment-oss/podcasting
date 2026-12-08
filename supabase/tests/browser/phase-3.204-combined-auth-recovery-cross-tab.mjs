import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {chromium,firefox,webkit} from "playwright";

const root=process.cwd();
const mime={".js":"text/javascript",".html":"text/html"};
const server=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
 const file=path.resolve(root,"."+pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 fs.readFile(file,(err,data)=>{
  if(err){res.writeHead(404).end("not found");return;}
  res.writeHead(200,{"content-type":mime[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});
  res.end(data);
 });
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port;
const A="10000000-0000-4000-8000-000000000001";
const B="10000000-0000-4000-8000-000000000002";

try{
 for(const[name,type] of [["chromium",chromium],["firefox",firefox],["webkit",webkit]]){
  const browser=await type.launch({headless:true});
  try{
   const context=await browser.newContext();
   const channelName="phase-3-204-"+name+"-"+crypto.randomUUID();
   await context.addInitScript(()=>localStorage.setItem("phase-3-204-session",JSON.stringify({userId:"10000000-0000-4000-8000-000000000001"})));
   const tabA=await context.newPage();
   const tabB=await context.newPage();
   await Promise.all([tabA.goto(base+"/supabase/tests/browser/fixture.html"),tabB.goto(base+"/supabase/tests/browser/fixture.html")]);

   const setup=page=>page.evaluate(async({channelName,A})=>{
    const {createAuthenticatedPlaylistQueueRuntime}=await import("/prototypes/authenticated-playlist-queue-runtime.js");
    const {createCrossTabAuthInvalidationCoordinator}=await import("/prototypes/cross-tab-auth-invalidation.js");
    const {createAuthRecoveryBackoff}=await import("/prototypes/auth-recovery-backoff.js");
    let failNext=false,callback,verificationCount=0;
    const auth={
     async getUser(){
      verificationCount++;
      if(failNext){failNext=false;throw new Error("synthetic transient Auth outage");}
      const value=JSON.parse(localStorage.getItem("phase-3-204-session")||"null");
      return {data:{user:value?.userId?{id:value.userId}:null},error:null};
     },
     onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};}
    };
    const runtime=createAuthenticatedPlaylistQueueRuntime({
     auth,
     queue:{async list({ownerId}){return [{ownerId,status:"queued"}];}}
    });
    const coordinator=createCrossTabAuthInvalidationCoordinator({
     runtime,channel:new BroadcastChannel(channelName),nonce:crypto.randomUUID()
    });
    const scheduled=new Map();let scheduleId=0;
    const backoff=createAuthRecoveryBackoff({
     schedule(fn){const id=++scheduleId;scheduled.set(id,fn);return id;},
     cancel(id){scheduled.delete(id);},
     delays:[0],
     onRetry(){callback?.("TOKEN_REFRESHED",{user:{id:A}});}
    });
    await runtime.start();
    window.__phase204={
     runtime,coordinator,backoff,
     setFailNext(){failNext=true;},
     getVerificationCount(){return verificationCount;},
     fireRetry(){const [id,fn]=scheduled.entries().next().value||[];if(!fn)return false;scheduled.delete(id);fn();return true;}
    };
    return runtime.getState();
   },{channelName,A});
   assert.equal((await setup(tabA)).userId,A,name+" first tab verifies initial account");
   assert.equal((await setup(tabB)).userId,A,name+" second tab independently verifies initial account");

   // Sign-out invalidation locks both tabs and carries no identity.
   await tabA.evaluate(async()=>{
    localStorage.setItem("phase-3-204-session","null");
    await window.__phase204.coordinator.invalidate("SIGNED_OUT");
   });
   await Promise.all([tabA,tabB].map(page=>page.waitForFunction(()=>["stopped","signed_out"].includes(window.__phase204.runtime.getState().state))));
   assert.equal((await tabA.evaluate(()=>window.__phase204.runtime.diagnostics())).state,"locked",name+" signed-out tab hides diagnostics");
   assert.equal((await tabB.evaluate(()=>window.__phase204.runtime.diagnostics())).state,"locked",name+" peer tab hides diagnostics");

   // Switch to B. Both tabs deliberately encounter one transient Auth failure.
   await tabA.evaluate(B=>{
    localStorage.setItem("phase-3-204-session",JSON.stringify({userId:B}));
    window.__phase204.setFailNext();
   },B);
   // Arm the peer before broadcasting so its verification cannot win the race.
   await tabB.evaluate(()=>window.__phase204.setFailNext());
   await tabA.evaluate(()=>window.__phase204.coordinator.invalidate("ACCOUNT_CHANGED"));
   await Promise.all([tabA,tabB].map(page=>page.waitForFunction(()=>window.__phase204.runtime.getState().state==="signed_out")));
   assert.equal((await tabA.evaluate(()=>window.__phase204.runtime.diagnostics())).state,"locked",name+" transient failure keeps initiating tab locked");
   assert.equal((await tabB.evaluate(()=>window.__phase204.runtime.diagnostics())).state,"locked",name+" transient failure keeps peer tab locked");

   // Recovery callback is only a signal; each tab re-reads Auth via its own callback.
   await Promise.all([tabA,tabB].map(page=>page.evaluate(()=>{
    window.__phase204.backoff.fail();
    if(!window.__phase204.fireRetry())throw new Error("expected a scheduled recovery attempt");
   })));
   await Promise.all([tabA,tabB].map(page=>page.waitForFunction(()=>window.__phase204.runtime.getState().userId==="10000000-0000-4000-8000-000000000002")));
   for(const page of [tabA,tabB]){
    const result=await page.evaluate(()=>window.__phase204.runtime.diagnostics());
    assert.equal(result.state,"ready",name+" recovered tab exposes diagnostics only after verified Auth");
    assert.equal(result.total,1,name+" recovered diagnostics are owner-scoped");
   }

   // A forged identity field in the broadcast cannot change either tab's verified owner.
   const verificationBefore=await Promise.all([tabA,tabB].map(page=>page.evaluate(()=>window.__phase204.getVerificationCount())));
   await tabA.evaluate(channelName=>{
    const channel=new BroadcastChannel(channelName);
    channel.postMessage({protocol:"crowrules-auth-invalidation/v1",event:"SESSION_INVALIDATED",nonce:"forged",userId:"10000000-0000-4000-8000-000000000001",access_token:"not-a-real-token"});
    channel.close();
   },channelName);
   await Promise.all([tabA,tabB].map((page,index)=>page.waitForFunction(before=>window.__phase204.getVerificationCount()>before,verificationBefore[index])));
   await Promise.all([tabA,tabB].map(page=>page.waitForFunction(()=>window.__phase204.runtime.getState().userId==="10000000-0000-4000-8000-000000000002")));
   await context.close();
   console.log("PASS "+name+": cross-tab sign-out, account switch, transient failure lock, bounded retry signal, independent authoritative re-verification, forged identity rejection");
  }finally{await browser.close();}
 }
}finally{server.close();}
