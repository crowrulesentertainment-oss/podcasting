import {assert,assertEquals,assertRejects} from "jsr:@std/assert";
import {buildEpisodePlaylistOperation,sendEpisodePlaylistOperation} from "../../prototypes/episode-playlist-sync-boundary.js";
const id="123e4567-e89b-42d3-a456-426614174000";
const owner="123e4567-e89b-42d3-a456-426614174099";
const episode="123e4567-e89b-42d3-a456-426614174001";
const base={operation_id:id,playlist_id:episode,expected_revision:4,payload:{}};
Deno.test("Phase 3.148 accepts the six episode-playlist operations",()=>{
 const cases=[
  {operation_id:id,action:"playlist.create",payload:{name:"Road stories",description:null,is_public:false}},
  {action:"playlist.update",...base,payload:{name:"Road stories",description:"Local voices",is_public:true}},
  {action:"episode.add",...base,payload:{episode_id:episode}},
  {action:"episode.remove",...base,payload:{episode_id:episode}},
  {action:"episode.reorder",...base,payload:{ordered_episode_ids:[episode]}},
  {action:"playlist.delete",...base,payload:{}}
 ];
 for(const item of cases){const operation=buildEpisodePlaylistOperation(item);assertEquals(operation.protocol,"episode-playlist-sync/v1");assertEquals(operation.action,item.action);}
});
Deno.test("create has no client playlist ID or revision",()=>{
 const operation=buildEpisodePlaylistOperation({operation_id:id,action:"playlist.create",payload:{name:"New",description:null,is_public:false}});
 assert(!("playlist_id" in operation));assert(!("expected_revision" in operation));
});
Deno.test("operation rejects caller owner identity, malformed IDs and extra payload fields",()=>{
 for(const item of [
  {...base,action:"episode.add",owner_id:id,payload:{episode_id:episode}},
  {...base,action:"episode.add",playlist_id:"not-a-uuid",payload:{episode_id:episode}},
  {...base,action:"episode.add",payload:{episode_id:episode,owner_id:id}},
  {...base,action:"episode.reorder",payload:{ordered_episode_ids:[episode,episode]}},
  {...base,action:"playlist.update",payload:{name:"",description:null,is_public:false}}
 ]){let rejected=false;try{buildEpisodePlaylistOperation(item);}catch{rejected=true;}assert(rejected);}
});
Deno.test("transport requires a current authenticated session and does not send owner_id",async()=>{
 let sent: {accessToken:string;operation:Record<string,unknown>} | undefined;
 const operation=buildEpisodePlaylistOperation({operation_id:id,action:"playlist.create",payload:{name:"New",description:null,is_public:false}});
 const result=await sendEpisodePlaylistOperation({operation,expectedUserId:owner,getSession:async()=>({user:{id:owner},access_token:"ephemeral"}),invoke:async (input: {accessToken:string;operation:Record<string,unknown>})=>{sent=input;return {protocol:"episode-playlist-sync/v1",operation_id:id,status:"acknowledged",revision:1,playlist_id:episode};}});
 assert(result);assert(sent);assertEquals(result.status,"acknowledged");assertEquals(sent.accessToken,"ephemeral");assert(!("owner_id" in sent));assert(!("user_id" in sent.operation));
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:owner,getSession:async()=>null,invoke:async()=>({})}));
});
Deno.test("unknown acknowledgements and operation mismatches fail closed",async()=>{
 const operation=buildEpisodePlaylistOperation({operation_id:id,action:"playlist.create",payload:{name:"New",description:null,is_public:false}});
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:owner,getSession:async()=>({user:{id:owner},access_token:"t"}),invoke:async()=>({operation_id:id,status:"unknown"})}));
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:owner,getSession:async()=>({user:{id:owner},access_token:"t"}),invoke:async()=>({protocol:"episode-playlist-sync/v1",operation_id:episode,status:"acknowledged",revision:1,playlist_id:episode})}));
});
Deno.test("transport returns normalized conflicts without retrying",async()=>{
 const operation=buildEpisodePlaylistOperation({operation_id:id,action:"episode.remove",playlist_id:episode,expected_revision:5,payload:{episode_id:episode}});
 let calls=0;
 const result=await sendEpisodePlaylistOperation({operation,expectedUserId:owner,getSession:async()=>({user:{id:owner},access_token:"t"}),invoke:async()=>{calls++;return {protocol:"episode-playlist-sync/v1",operation_id:id,status:"conflict",revision:6,server_snapshot:{playlist_id:episode,name:"Saved",description:null,is_public:false,ordered_episode_ids:[]}};}});
 assert(result);assertEquals(result.status,"conflict");assertEquals(calls,1);
});
Deno.test("uncertain transport failure propagates and is never silently retried",async()=>{
 const operation=buildEpisodePlaylistOperation({operation_id:id,action:"playlist.delete",playlist_id:episode,expected_revision:1,payload:{}});
 let calls=0;
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:owner,getSession:async()=>({user:{id:owner},access_token:"t"}),invoke:async()=>{calls++;throw new Error("network outcome unknown");}}));
 assertEquals(calls,1);
});
