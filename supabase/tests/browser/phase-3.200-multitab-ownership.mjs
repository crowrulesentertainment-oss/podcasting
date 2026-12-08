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
const PLAYLIST="20000000-0000-4000-8000-000000000002",EP="30000000-0000-4000-8000-000000000001";
const operationId=()=>crypto.randomUUID();
const op=(id)=>({protocol:"episode-playlist-sync/v1",operation_id:id,action:"episode.add",playlist_id:PLAYLIST,expected_revision:1,episode_id:EP});
async function queueAction(page,db,action,args={}){
 return page.evaluate(async({db,action,args})=>{
  const {createIndexedDBQueueStore}=await import("/prototypes/episode-playlist-indexeddb-store.js");
  const {createEpisodePlaylistOfflineQueue}=await import("/prototypes/episode-playlist-offline-queue.js");
  const store=createIndexedDBQueueStore({indexedDB,databaseName:db});
  const queue=createEpisodePlaylistOfflineQueue({store,now:()=>args.now??Date.now(),leaseMs:args.leaseMs??30000});
  try{
   if(action==="enqueue")return await queue.enqueue({ownerId:args.ownerId,playlistKey:"playlist:"+args.playlistId,operation:args.operation});
   if(action==="list")return await queue.list({ownerId:args.ownerId});
   if(action==="claim")return await queue.claimNext({ownerId:args.ownerId,workerId:args.workerId});
   if(action==="ack")return await queue.acknowledge({ownerId:args.ownerId,operationId:args.operationId,leaseToken:args.leaseToken,revision:2,playlistId:args.playlistId});
   if(action==="close")return await store.close();
   throw new Error("unknown test action");
  }finally{await store.close();}
 },{db,action,args});
}
const browsers=[["chromium",chromium],["firefox",firefox],["webkit",webkit]];
try{
 for(const[name,type]of browsers){
  const browser=await type.launch({headless:true});
  try{
   const context=await browser.newContext();
   const tabA=await context.newPage(),tabB=await context.newPage();
   await Promise.all([tabA.goto(base+"/supabase/tests/browser/fixture.html"),tabB.goto(base+"/supabase/tests/browser/fixture.html")]);
   const db="phase-3-200-"+name+"-"+crypto.randomUUID();
   const opA=op(operationId()),opB=op(operationId());
   await queueAction(tabA,db,"enqueue",{ownerId:A,playlistId:PLAYLIST,operation:opA});
   await queueAction(tabB,db,"enqueue",{ownerId:B,playlistId:PLAYLIST,operation:opB});
   await tabA.reload();
   const [recordsA,recordsB]=await Promise.all([
    queueAction(tabA,db,"list",{ownerId:A}),queueAction(tabB,db,"list",{ownerId:B})
   ]);
   assert.deepEqual(recordsA.map(r=>r.owner_id),[A],name+" account A sees only A");
   assert.deepEqual(recordsB.map(r=>r.owner_id),[B],name+" account B sees only B");
   const [claimA1,claimA2]=await Promise.all([
    queueAction(tabA,db,"claim",{ownerId:A,workerId:"tab-a"}),
    queueAction(tabB,db,"claim",{ownerId:A,workerId:"tab-b"})
   ]);
   assert.equal([claimA1,claimA2].filter(Boolean).length,1,name+" two tabs compete for one A operation");
   const winner=claimA1||claimA2;
   await assert.rejects(()=>queueAction(tabB,db,"ack",{ownerId:B,operationId:opA.operation_id,leaseToken:winner.leaseToken,playlistId:PLAYLIST}),/claim lease missing/);
   await queueAction(claimA1?tabA:tabB,db,"ack",{ownerId:A,operationId:opA.operation_id,leaseToken:winner.leaseToken,playlistId:PLAYLIST});
   assert.equal((await queueAction(tabA,db,"list",{ownerId:A}))[0].status,"acknowledged",name+" correct owner can acknowledge");
   assert.equal((await queueAction(tabB,db,"list",{ownerId:B}))[0].status,"queued",name+" A mutation does not affect B");
   await context.close();

   const recoveryContext=await browser.newContext(),rA=await recoveryContext.newPage(),rB=await recoveryContext.newPage();
   await Promise.all([rA.goto(base+"/supabase/tests/browser/fixture.html"),rB.goto(base+"/supabase/tests/browser/fixture.html")]);
   const recoveryDb="phase-3-200-recovery-"+name+"-"+crypto.randomUUID();
   const recoveryA=op(operationId()),recoveryB=op(operationId());
   await queueAction(rA,recoveryDb,"enqueue",{ownerId:A,playlistId:PLAYLIST,operation:recoveryA});
   await queueAction(rB,recoveryDb,"enqueue",{ownerId:B,playlistId:PLAYLIST,operation:recoveryB});
   await queueAction(rA,recoveryDb,"claim",{ownerId:A,workerId:"a-worker",now:10000,leaseMs:1000});
   await queueAction(rB,recoveryDb,"claim",{ownerId:B,workerId:"b-worker",now:10000,leaseMs:1000});
   const recoveredB=await queueAction(rB,recoveryDb,"claim",{ownerId:B,workerId:"b-recovery",now:12000,leaseMs:1000});
   assert.equal(recoveredB.record.operation.operation_id,recoveryB.operation_id,name+" B can recover its expired claim");
   assert.equal((await queueAction(rA,recoveryDb,"list",{ownerId:A}))[0].status,"claimed",name+" B recovery leaves A claim untouched");
   await recoveryContext.close();

   const blocked=await browser.newContext();
   await blocked.addInitScript(()=>Object.defineProperty(window,"indexedDB",{configurable:true,get(){throw new Error("storage blocked by browser policy");}}));
   const blockedPage=await blocked.newPage();await blockedPage.goto(base+"/supabase/tests/browser/fixture.html");
   const blockedResult=await blockedPage.evaluate(async()=>{
    try{const{createIndexedDBQueueStore}=await import("/prototypes/episode-playlist-indexeddb-store.js");const store=createIndexedDBQueueStore({indexedDB,databaseName:"phase-3-200-blocked"});await store.transact(s=>s.nextSequence);return "unexpected-success";}
    catch(error){return String(error.message);}
   });
   assert.match(blockedResult,/storage blocked/ ,name+" storage denial fails closed");
   await blocked.close();
   console.log("PASS "+name+": shared IndexedDB across tabs, reload persistence, owner partitions, exclusive claims, cross-owner mutation rejection, scoped expired-claim recovery, blocked-storage failure");
  }finally{await browser.close();}
 }
}finally{server.close();}
