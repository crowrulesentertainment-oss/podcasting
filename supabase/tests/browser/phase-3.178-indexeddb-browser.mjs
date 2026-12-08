import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium, firefox } from "playwright";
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
const USER="10000000-0000-4000-8000-000000000001", OTHER="10000000-0000-4000-8000-000000000002";
const PLAYLIST="20000000-0000-4000-8000-000000000002", EP="30000000-0000-4000-8000-000000000001";
const id=()=>crypto.randomUUID();
async function setup(page,db){
 return page.evaluate(async ({db,USER,PLAYLIST,EP})=>{
  const {createIndexedDBQueueStore}=await import("/prototypes/episode-playlist-indexeddb-store.js");
  const {createEpisodePlaylistOfflineQueue}=await import("/prototypes/episode-playlist-offline-queue.js");
  const store=createIndexedDBQueueStore({indexedDB,databaseName:db});
  const queue=createEpisodePlaylistOfflineQueue({store,now:()=>Date.now(),leaseMs:30000});
  const operation={protocol:"episode-playlist-sync/v1",operation_id:crypto.randomUUID(),action:"episode.add",playlist_id:PLAYLIST,expected_revision:1,episode_id:EP};
  return {operation};
 },{db,USER,PLAYLIST,EP});
}
async function evalQueue(page,db,action,args={}){
 return page.evaluate(async ({db,action,args,USER})=>{
  const {createIndexedDBQueueStore}=await import("/prototypes/episode-playlist-indexeddb-store.js");
  const {createEpisodePlaylistOfflineQueue}=await import("/prototypes/episode-playlist-offline-queue.js");
  const store=createIndexedDBQueueStore({indexedDB,databaseName:db});
  const queue=createEpisodePlaylistOfflineQueue({store,now:()=>Date.now(),leaseMs:30000});
  try{
   if(action==="enqueue")return await queue.enqueue({ownerId:USER,playlistKey:"playlist:"+args.playlistId,operation:args.operation});
   if(action==="list")return await queue.list({ownerId:args.ownerId||USER});
   if(action==="claim")return await queue.claimNext({ownerId:USER,workerId:args.workerId});
   if(action==="close")return await store.close();
  }finally{if(action!=="close")await store.close();}
 },{db,action,args,USER});
}
const browsers=[["chromium",chromium],["firefox",firefox]];
try{
 for(const [name,type] of browsers){
  const browser=await type.launch({headless:true});
  try{
   const context=await browser.newContext();
   const page=await context.newPage();await page.goto(base+"/supabase/tests/browser/fixture.html");
   const db="phase-3-178-"+name+"-"+id();
   const {operation}=await setup(page,db);
   await evalQueue(page,db,"enqueue",{operation,playlistId:PLAYLIST});
   await page.reload();
   const records=await evalQueue(page,db,"list");
   assert.equal(records.length,1, name+" reload persistence");
   assert.equal(records[0].operation.operation_id,operation.operation_id);
   const second=await context.newPage();await second.goto(base+"/supabase/tests/browser/fixture.html");
   const [claimA,claimB]=await Promise.all([
    evalQueue(page,db,"claim",{workerId:"tab-a"}),
    evalQueue(second,db,"claim",{workerId:"tab-b"})
   ]);
   assert.equal([claimA,claimB].filter(Boolean).length,1,name+" cross-tab exclusive claim");
   const other=await evalQueue(page,db,"list",{ownerId:OTHER});
   assert.equal(other.length,0,name+" account isolation");
   await context.close();
   const failing=await browser.newContext();
   await failing.addInitScript(()=>Object.defineProperty(window,"indexedDB",{configurable:true,get(){throw new Error("storage blocked by browser policy");}}));
   const blocked=await failing.newPage();await blocked.goto(base+"/supabase/tests/browser/fixture.html");
   const outcome=await blocked.evaluate(async()=>{
    try{const {createIndexedDBQueueStore}=await import("/prototypes/episode-playlist-indexeddb-store.js");const s=createIndexedDBQueueStore({indexedDB,databaseName:"blocked"});await s.transact(x=>x.nextSequence);return "unexpected-success";}
    catch(e){return String(e.message);}
   });
   assert.match(outcome,/storage blocked/ ,name+" storage errors propagate");
   await failing.close();
   console.log("PASS "+name+": reload persistence, cross-tab exclusive claim, account isolation, blocked-storage fail-closed");
  }finally{await browser.close();}
 }
}finally{server.close();}
