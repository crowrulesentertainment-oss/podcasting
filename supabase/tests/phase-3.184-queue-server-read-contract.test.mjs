import assert from "node:assert/strict";
import {createPlaylistQueueServerReadHandler} from "../../prototypes/playlist-queue-server-read-contract.js";
const A="40000000-0000-4000-8000-000000000001";
const B="40000000-0000-4000-8000-000000000002";
const OP="40000000-0000-4000-8000-000000000011";
const token="header.payload.signature";
const raw={owner_id:A,user_id:A,status:"queued",attempts:1,created_at:"2026-12-08T12:00:00Z",updated_at:"2026-12-08T12:01:00Z",operation:{operation_id:OP,action:"episode.add",playlist_id:B,episode_id:B,payload:{secret:"private"}},lease:{token:"secret-lease",worker_id:"internal"},server_snapshot:{secret:"snapshot"},transport_error:"private detail"};
function setup({claims={sub:A,role:"authenticated",user_metadata:{sub:B}},records=[raw]}={}){
 const calls=[];
 const handler=createPlaylistQueueServerReadHandler({
  async verifyBearerToken(value){calls.push({verify:value});return claims;},
  async readOwnedQueue(args){calls.push({read:Object.keys(args)});return {records,nextCursor:null};}
 });
 return {handler,calls};
}
{
 const {handler,calls}=setup();
 const out=await handler.handle({authorization:"Bearer "+token});
 assert.equal(out.status,200);
 assert.equal(out.body.protocol,"playlist-queue-dashboard/v1");
 assert.equal(out.body.records.length,1);
 assert.deepEqual(calls,[{verify:token},{read:["accessToken","limit","cursor"]}]);
 const json=JSON.stringify(out.body);
 for(const secret of ["owner_id","user_id","episode_id","payload","private","secret-lease","worker_id","server_snapshot","transport_error","user_metadata"])
  assert.equal(json.includes(secret),false,"response excludes "+secret);
 assert.equal(out.body.records[0].operation_id,OP);
 assert.equal(out.body.records[0].playlist_id,B);
}
{
 let reads=0;
 const handler=createPlaylistQueueServerReadHandler({async verifyBearerToken(){throw new Error("bad signature");},async readOwnedQueue(){reads++;return {records:[]};}});
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token}),e=>e.status===401);
 assert.equal(reads,0,"invalid token never reaches data source");
}
{
 const {handler}=setup({claims:{sub:A,role:"anon"}});
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token}),e=>e.status===401);
}
{
 const {handler}=setup();
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token,query:{owner_id:B}}),/unsupported query/);
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token,query:{user_id:B}}),/unsupported query/);
}
{
 const {handler}=setup();
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token,query:{limit:51}}),/page size/);
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token,query:{limit:0}}),/page size/);
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token,query:{cursor:"x".repeat(257)}}),/cursor/);
}
{
 const {handler}=setup({records:[{...raw,owner_id:B}]});
 const out=await handler.handle({authorization:"Bearer "+token});
 assert.equal(out.body.records.length,1,"owner fields are not accepted as client filters or serialized response fields");
}
{
 const {handler}=setup({records:[{...raw,attempts:-1}]});
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token}),/attempt count/);
}
{
 const {handler}=setup({records:[{...raw,operation:{...raw.operation,action:"admin.delete"}}]});
 await assert.rejects(()=>handler.handle({authorization:"Bearer "+token}),/operation action/);
}
{
 let seen;
 const handler=createPlaylistQueueServerReadHandler({
  async verifyBearerToken(){return {sub:A,role:"authenticated",user_metadata:{sub:B}};},
  async readOwnedQueue(args){seen=args;return {records:[],nextCursor:"page-2"};}
 });
 const out=await handler.handle({authorization:"Bearer "+token,query:{limit:"10",cursor:"page-1"}});
 assert.deepEqual(seen,{accessToken:token,limit:10,cursor:"page-1"},"data source receives only verified-token context and bounded pagination");
 assert.equal(out.body.next_cursor,"page-2");
}
console.log("PASS Phase 3.184: verified bearer required, authenticated role, no caller owner filters, user_metadata ignored, bounded pagination, strict response allowlist, no sensitive fields, malformed rows rejected");
