import assert from "node:assert/strict";
import http from "node:http";import fs from "node:fs";import path from "node:path";import {chromium,firefox,webkit} from "playwright";
const root=process.cwd(),mime={".js":"text/javascript",".html":"text/html"};
const server=http.createServer((req,res)=>{const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname),file=path.resolve(root,"."+pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end("not found");return;}res.writeHead(200,{"content-type":mime[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});res.end(data);});});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const base="http://127.0.0.1:"+server.address().port;
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002";
try{for(const[name,type]of [["chromium",chromium],["firefox",firefox],["webkit",webkit]]){const browser=await type.launch({headless:true});try{const page=await browser.newPage();await page.goto(base+"/supabase/tests/browser/fixture.html");const result=await page.evaluate(async({A,B})=>{
 const {createAuthenticatedPlaylistQueueRuntime}=await import("/prototypes/authenticated-playlist-queue-runtime.js");
 const {createAuthRecoveryBackoff}=await import("/prototypes/auth-recovery-backoff.js");
 const jobs=new Map();let jobId=0;const schedule=(fn,delay)=>{const id=++jobId;jobs.set(id,{fn,delay});return id;};const cancel=id=>jobs.delete(id);const fire=id=>{const j=jobs.get(id);if(!j)return false;jobs.delete(id);j.fn();return j.delay;};
 let failures=3,identity=A,callback;const auth={async getUser(){if(failures-->0)throw Error("synthetic offline");return {data:{user:{id:identity}},error:null};},onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){}}}};}};
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth,queue:{async list({ownerId}){return [{ownerId,status:"queued"}];}}});
 await runtime.start();const hidden=await runtime.diagnostics();
 const retries=[];const backoff=createAuthRecoveryBackoff({schedule,cancel,delays:[5,10,20,20],onRetry:meta=>retries.push(meta)});
 backoff.fail();backoff.fail();const pending=[...jobs.keys()][0];const firstDelay=fire(pending);
 backoff.fail();const second=[...jobs.keys()][0];const secondDelay=fire(second);
 backoff.fail();const third=[...jobs.keys()][0];const thirdDelay=fire(third);backoff.fail();const fourth=[...jobs.keys()][0];const fourthDelay=fire(fourth);const exhausted=backoff.fail();
 identity=B;callback?.("TOKEN_REFRESHED",{user:{id:A}});await new Promise(resolve=>setTimeout(resolve,0));callback?.("TOKEN_REFRESHED",{user:{id:A}});await new Promise(resolve=>setTimeout(resolve,0));
 return {hidden,firstDelay,secondDelay,thirdDelay,fourthDelay,retries,exhausted,recovered:runtime.getState(),diagnostics:await runtime.diagnostics()};
 },{A,B});
 assert.equal(result.hidden.state,"locked",name+" repeated transient failures keep diagnostics locked");
 assert.deepEqual([result.firstDelay,result.secondDelay,result.thirdDelay,result.fourthDelay],[10,20,20,false],name+" backoff escalates, caps, and reports no pending callback after exhaustion");
 assert.deepEqual(result.retries.map(x=>x.attempt),[2,3,4],name+" retry callbacks are sequenced");
 assert.equal(result.exhausted.state,"exhausted",name+" retry budget is bounded");
 assert.equal(result.recovered.userId,B,name+" recovery verifies authoritative identity, not callback payload");
 assert.equal(result.diagnostics.total,1,name+" diagnostics return only after verified recovery");
 console.log("PASS "+name+": repeated failure lock, bounded backoff, duplicate failure coalescing, verified identity recovery");
 }finally{await browser.close();}}}finally{server.close();}
