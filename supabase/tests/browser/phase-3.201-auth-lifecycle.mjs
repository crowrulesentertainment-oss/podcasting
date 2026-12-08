import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {chromium,firefox,webkit} from "playwright";

const root=process.cwd();
const mime={".js":"text/javascript",".html":"text/html",".mjs":"text/javascript"};
const server=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
 const file=path.resolve(root,"."+pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end("not found");return;}res.writeHead(200,{"content-type":mime[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});res.end(data);});
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port;
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002";
const browsers=[["chromium",chromium],["firefox",firefox],["webkit",webkit]];
try{
 for(const[name,type]of browsers){
  const browser=await type.launch({headless:true});
  try{
   const context=await browser.newContext();
   const channelName="phase-3-201-"+name+"-"+crypto.randomUUID();
   await context.addInitScript(({channelName})=>{localStorage.setItem("phase-3-201-session",JSON.stringify({userId:"10000000-0000-4000-8000-000000000001"}));}, {channelName});
   const tabA=await context.newPage(),tabB=await context.newPage();
   await Promise.all([tabA.goto(base+"/supabase/tests/browser/fixture.html"),tabB.goto(base+"/supabase/tests/browser/fixture.html")]);
   const setup=async(page,tabNonce)=>page.evaluate(async({channelName,tabNonce,A,B})=>{
    const {createAuthenticatedPlaylistQueueRuntime}=await import("/prototypes/authenticated-playlist-queue-runtime.js");
    const {createCrossTabAuthInvalidationCoordinator}=await import("/prototypes/cross-tab-auth-invalidation.js");
    const auth={
     async getUser(){const value=JSON.parse(localStorage.getItem("phase-3-201-session")||"null");return {data:{user:value?.userId?{id:value.userId}:null},error:null};},
     onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}
    };
    const queue={async list({ownerId}){return [{ownerId,status:"queued"},{ownerId:ownerId===A?B:A,status:"conflict"}].filter(x=>x.ownerId===ownerId).map(x=>({status:x.status}));}};
    const runtime=createAuthenticatedPlaylistQueueRuntime({auth,queue});
    const channel=new BroadcastChannel(channelName);
    const coordinator=createCrossTabAuthInvalidationCoordinator({runtime,channel,nonce:tabNonce});
    await runtime.start();
    window.__phase201={runtime,coordinator};
    return runtime.getState();
   },{channelName,tabNonce,A,B});
   assert.equal((await setup(tabA,"tab-a")).userId,A,name+" tab A verifies current user");
   assert.equal((await setup(tabB,"tab-b")).userId,A,name+" tab B independently verifies current user");
   const diagnostics=page=>page.evaluate(()=>window.__phase201.runtime.diagnostics());
   assert.equal((await diagnostics(tabA)).total,1,name+" diagnostics initially scoped");

   // Sign-out is a broadcast lock signal; it contains no identity or session.
   await tabA.evaluate(()=>{localStorage.setItem("phase-3-201-session","null");return window.__phase201.coordinator.invalidate("SIGNED_OUT");});
   await tabB.waitForFunction(()=>window.__phase201.runtime.getState().state==="stopped"||window.__phase201.runtime.getState().state==="signed_out");
   assert.equal((await diagnostics(tabA)).state,"locked",name+" initiating tab locks on sign-out");
   assert.equal((await diagnostics(tabB)).state,"locked",name+" peer tab locks on sign-out");

   // Account switch: each tab locks, then independently verifies B using its own auth.getUser().
   // Confirm both tabs observe the new synthetic session before invalidation.
   // This removes a Firefox localStorage propagation race from the test setup.
   await Promise.all([tabA,tabB].map(page=>page.evaluate(B=>localStorage.setItem("phase-3-201-session",JSON.stringify({userId:B})),B)));
   await Promise.all([tabA,tabB].map(page=>page.waitForFunction(()=>JSON.parse(localStorage.getItem("phase-3-201-session")||"null")?.userId==="10000000-0000-4000-8000-000000000002")));
   await tabA.evaluate(()=>window.__phase201.coordinator.invalidate("ACCOUNT_CHANGED"));
   try{await Promise.all([tabA.waitForFunction(()=>window.__phase201.runtime.getState().userId==="10000000-0000-4000-8000-000000000002"),tabB.waitForFunction(()=>window.__phase201.runtime.getState().userId==="10000000-0000-4000-8000-000000000002")]);}catch(error){const states=await Promise.all([tabA,tabB].map(page=>page.evaluate(()=>({runtime:window.__phase201.runtime.getState(),session:localStorage.getItem("phase-3-201-session")}))));throw new Error(name+" account-switch state diagnostics: "+JSON.stringify(states)+"; "+error.message);}
   assert.equal((await diagnostics(tabA)).total,1,name+" switched tab only sees B-scoped diagnostics");
   assert.equal((await diagnostics(tabB)).total,1,name+" peer tab only sees B-scoped diagnostics");

   // Forged identity/session fields in a message are ignored; only event type invalidates.
   await tabA.evaluate(()=>{const c=new BroadcastChannel("phase-3-201-forgery");c.close();});
   await tabB.evaluate(channelName=>{
    const c=new BroadcastChannel(channelName);
    c.postMessage({protocol:"crowrules-auth-invalidation/v1",event:"SESSION_INVALIDATED",nonce:"attacker",userId:"10000000-0000-4000-8000-000000000001",access_token:"forged-secret"});
    c.close();
   },channelName);
   await Promise.all([tabA.waitForFunction(()=>window.__phase201.runtime.getState().userId==="10000000-0000-4000-8000-000000000002"),tabB.waitForFunction(()=>window.__phase201.runtime.getState().userId==="10000000-0000-4000-8000-000000000002")]);

   // Session expiry invalidates both tabs; re-verification returns no user and stays locked.
   await tabA.evaluate(async()=>{localStorage.setItem("phase-3-201-session","null");await window.__phase201.coordinator.invalidate("SESSION_INVALIDATED");});
   await Promise.all([tabA.waitForFunction(()=>window.__phase201.runtime.getState().state==="signed_out"),tabB.waitForFunction(()=>window.__phase201.runtime.getState().state==="signed_out")]);
   assert.equal((await diagnostics(tabA)).state,"locked",name+" expired session hides diagnostics");
   assert.equal((await diagnostics(tabB)).state,"locked",name+" peer expired session hides diagnostics");

   await context.close();
   console.log("PASS "+name+": independent auth verification, cross-tab sign-out lock, account-switch re-verification, forged identity/token rejection, expired-session lock");
  }finally{await browser.close();}
 }
}finally{server.close();}
