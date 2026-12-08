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
 fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end("not found");return;}res.writeHead(200,{"content-type":mime[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});res.end(data);});
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port;
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002";
try{
 for(const[name,type] of [["chromium",chromium],["firefox",firefox],["webkit",webkit]]){
  const browser=await type.launch({headless:true});
  try{
   const context=await browser.newContext();
   const channelName="phase-3-207-"+name+"-"+crypto.randomUUID();
   await context.addInitScript(()=>localStorage.setItem("phase-3-207-session",JSON.stringify({userId:"10000000-0000-4000-8000-000000000001"})));
   const tabs=[await context.newPage(),await context.newPage()];
   await Promise.all(tabs.map(p=>p.goto(base+"/supabase/tests/browser/fixture.html")));
   const setup=page=>page.evaluate(async({channelName,A})=>{
    const {createAuthenticatedPlaylistLifecycle}=await import("/prototypes/authenticated-playlist-lifecycle.js");
    let userCallback,failNext=false,storageFail=false,closed=false,unsubscribe=false,verified=0,seq=0;
    const jobs=new Map();
    const auth={
     async getUser(){verified++;if(failNext){failNext=false;throw new Error("synthetic Auth outage");}const session=JSON.parse(localStorage.getItem("phase-3-207-session")||"null");return {data:{user:session?.userId?{id:session.userId}:null},error:null};},
     onAuthStateChange(fn){userCallback=fn;return {data:{subscription:{unsubscribe(){unsubscribe=true;}}}};}
    };
    const queue={async list({ownerId}){if(storageFail)throw new Error("synthetic storage outage");return [{ownerId,status:"queued"}];}};
    const channel=new BroadcastChannel(channelName);
    const lifecycle=createAuthenticatedPlaylistLifecycle({
     auth,queue,channel,nonce:crypto.randomUUID(),
     scheduleRetry(fn){const id=++seq;jobs.set(id,fn);return id;},
     cancelRetry(id){jobs.delete(id);},retryDelays:[5]
    });
    await lifecycle.start();
    window.__phase207={
     lifecycle,jobs,
     setUser(id){localStorage.setItem("phase-3-207-session",JSON.stringify({userId:id}));},
     failNext(){failNext=true;},
     setStorageFail(v){storageFail=v;},
     fireRetry(){const [id,fn]=jobs.entries().next().value||[];if(!fn)return false;jobs.delete(id);fn();return true;},
     verificationCount(){return verified;},
     async close(){lifecycle.close();closed=true;},
     flags(){return {closed,unsubscribe,jobs:jobs.size};},
     authEvent(event,session){userCallback?.(event,session);}
    };
    return lifecycle.getState();
   },{channelName,A});
   assert.deepEqual((await Promise.all(tabs.map(setup))).map(x=>x.userId),[A,A],name+" both tabs independently verify initial user");
   // Confirm the new synthetic session in both tabs before broadcasting.
   // This avoids relying on cross-process localStorage propagation timing in Firefox.
   await Promise.all(tabs.map(p=>p.evaluate(B=>window.__phase207.setUser(B),B)));
   await Promise.all(tabs.map(p=>p.waitForFunction(()=>JSON.parse(localStorage.getItem("phase-3-207-session")||"null")?.userId==="10000000-0000-4000-8000-000000000002")));
   await tabs[0].evaluate(()=>window.__phase207.lifecycle.invalidate("ACCOUNT_CHANGED"));
   await Promise.all(tabs.map(p=>p.waitForFunction(()=>window.__phase207.lifecycle.getState().userId==="10000000-0000-4000-8000-000000000002",{},{timeout:20000})));
   for(const p of tabs){const d=await p.evaluate(()=>window.__phase207.lifecycle.diagnostics());assert.equal(d.total,1,name+" diagnostics remain owner-scoped");}

   // A one-shot Auth outage is retried only after an independent getUser check.
   await tabs[0].evaluate(()=>{window.__phase207.failNext();return window.__phase207.lifecycle.invalidate("ACCOUNT_CHANGED");});
   await tabs[0].waitForFunction(()=>window.__phase207.lifecycle.getState().state==="signed_out");
   assert.equal(await tabs[0].evaluate(()=>window.__phase207.jobs.size),1,name+" transient failure schedules one retry");
   await tabs[0].evaluate(()=>{if(!window.__phase207.fireRetry())throw new Error("retry not scheduled");});
   await tabs[0].waitForFunction(()=>window.__phase207.lifecycle.getState().userId==="10000000-0000-4000-8000-000000000002");

   // Storage failures fail closed and expose no cached counts.
   await tabs[0].evaluate(()=>window.__phase207.setStorageFail(true));
   const locked=await tabs[0].evaluate(()=>window.__phase207.lifecycle.diagnostics());
   assert.equal(locked.state,"locked",name+" storage failure locks diagnostics");
   assert.equal(locked.total,0,name+" storage failure returns zero counts");
   assert.equal(await tabs[0].evaluate(()=>window.__phase207.lifecycle.hasStorageError()),true);

   // A forged payload can trigger invalidation but cannot supply an identity.
   const before=await tabs[1].evaluate(()=>window.__phase207.verificationCount());
   await tabs[0].evaluate(channelName=>{const c=new BroadcastChannel(channelName);c.postMessage({protocol:"crowrules-auth-invalidation/v1",event:"SESSION_INVALIDATED",nonce:"forged",userId:"10000000-0000-4000-8000-000000000001",access_token:"not-a-token"});c.close();},channelName);
   await tabs[1].waitForFunction(before=>window.__phase207.verificationCount()>before,before);
   await tabs[1].waitForFunction(()=>window.__phase207.lifecycle.getState().userId==="10000000-0000-4000-8000-000000000002");

   // Teardown cancels retries, closes channels, unsubscribes Auth and is idempotent.
   await tabs[0].evaluate(()=>{window.__phase207.failNext();return window.__phase207.lifecycle.invalidate("ACCOUNT_CHANGED");});
   await tabs[0].waitForFunction(()=>window.__phase207.jobs.size===1);
   await tabs[0].evaluate(async()=>{await window.__phase207.close();await window.__phase207.close();});
   const flags=await tabs[0].evaluate(()=>window.__phase207.flags());
   assert.equal(flags.closed,true,name+" adapter closed");
   assert.equal(flags.unsubscribe,true,name+" Auth subscription removed");
   assert.equal(flags.jobs,0,name+" retry cancelled on teardown");
   assert.equal((await tabs[0].evaluate(()=>window.__phase207.lifecycle.start())).state,"stopped",name+" closed adapter cannot restart");
   await context.close();
   console.log("PASS "+name+": Phase 3.206 adapter, two-tab account switch, bounded retry, storage fail-closed, forged payload, teardown");
  }finally{await browser.close();}
 }
}finally{server.close();}
