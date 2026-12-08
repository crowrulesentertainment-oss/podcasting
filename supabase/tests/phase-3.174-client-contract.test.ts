import {assertEquals,assertRejects} from "jsr:@std/assert";
import {buildEpisodePlaylistOperation,sendEpisodePlaylistOperation} from "../../prototypes/episode-playlist-sync-boundary.js";
const USER="10000000-0000-4000-8000-000000000001";
const PLAYLIST="20000000-0000-4000-8000-000000000002";
const EP1="30000000-0000-4000-8000-000000000001";
const EP2="30000000-0000-4000-8000-000000000002";
const OP="40000000-0000-4000-8000-000000000001";
const base={operation_id:OP,action:"playlist.create",payload:{name:"My list",description:null,is_public:false}};
Deno.test("Phase 3.174 flat wire envelope matches the server contract for all six actions",()=>{
 const create=buildEpisodePlaylistOperation(base);
 assertEquals(create,{protocol:"episode-playlist-sync/v1",operation_id:OP,action:"playlist.create",name:"My list",description:null,is_public:false});
 const existing=(action:string,payload:Record<string,unknown>)=>buildEpisodePlaylistOperation({operation_id:OP,action,playlist_id:PLAYLIST,expected_revision:4,payload});
 assertEquals(existing("playlist.update",{name:"New",description:null,is_public:true}).name,"New");
 assertEquals(existing("episode.add",{episode_id:EP1}).episode_id,EP1);
 assertEquals(existing("episode.remove",{episode_id:EP1}).episode_id,EP1);
 assertEquals(existing("episode.reorder",{ordered_episode_ids:[EP2,EP1]}).ordered_episode_ids,[EP2,EP1]);
 const del=existing("playlist.delete",{});
 assertEquals(Object.keys(del).sort(),["action","expected_revision","operation_id","playlist_id","protocol"].sort());
 assertEquals("payload" in create,false);
});
Deno.test("Phase 3.174 account-bound send validates acknowledgement and sends exactly once",async()=>{
 const operation=buildEpisodePlaylistOperation(base);
 let calls=0;let sent:any;
 const result=await sendEpisodePlaylistOperation({operation,expectedUserId:USER,
  getSession:async()=>({user:{id:USER},access_token:"ephemeral-token"}),
  invoke:async(input:any)=>{calls++;sent=input;return {protocol:"episode-playlist-sync/v1",operation_id:OP,status:"acknowledged",revision:1,playlist_id:PLAYLIST};}
 });
 assertEquals(calls,1);assertEquals(sent.operation,operation);assertEquals(sent.accessToken,"ephemeral-token");
 assertEquals(result,{status:"acknowledged",operation_id:OP,revision:1,playlist_id:PLAYLIST});
});
Deno.test("Phase 3.174 conflicts are validated and returned without automatic retry",async()=>{
 const operation=buildEpisodePlaylistOperation({...base,action:"playlist.update",playlist_id:PLAYLIST,expected_revision:3,payload:{name:"Edited",description:null,is_public:false}});
 let calls=0;
 const response={protocol:"episode-playlist-sync/v1",operation_id:OP,status:"conflict",revision:4,server_snapshot:{playlist_id:PLAYLIST,name:"Server",description:null,is_public:false,ordered_episode_ids:[EP1]}};
 const result=await sendEpisodePlaylistOperation({operation,expectedUserId:USER,getSession:async()=>({user:{id:USER},access_token:"token"}),invoke:async()=>{calls++;return response;}});
 assertEquals(calls,1);assertEquals(result.status,"conflict");assertEquals(result.revision,4);
});
Deno.test("Phase 3.174 fail-closed account, response, and uncertain transport cases",async()=>{
 const operation=buildEpisodePlaylistOperation(base);
 const invoke=async()=>({protocol:"episode-playlist-sync/v1",operation_id:OP,status:"acknowledged",revision:1,playlist_id:PLAYLIST});
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:USER,getSession:async()=>({user:{id:PLAYLIST},access_token:"token"}),invoke}));
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:USER,getSession:async()=>({user:{id:USER},access_token:"token"}),invoke:async()=>({protocol:"wrong",operation_id:OP,status:"acknowledged",revision:1,playlist_id:PLAYLIST})}));
 let calls=0;
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:USER,getSession:async()=>({user:{id:USER},access_token:"token"}),invoke:async()=>{calls++;throw new Error("network outcome unknown");}}));
 assertEquals(calls,1);
});
Deno.test("Phase 3.174 invalid payloads and invalid response shapes fail closed",async()=>{
 await assertRejects(async()=>buildEpisodePlaylistOperation({...base,payload:{name:"x",description:null,is_public:false,owner_id:USER}}));
 await assertRejects(async()=>buildEpisodePlaylistOperation({...base,action:"episode.reorder",payload:{ordered_episode_ids:[EP1,EP1]}}));
 await assertRejects(async()=>buildEpisodePlaylistOperation({...base,action:"playlist.update",playlist_id:PLAYLIST,expected_revision:0,payload:{name:"x",description:null,is_public:false}}));
 const operation=buildEpisodePlaylistOperation(base);
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:USER,getSession:async()=>({user:{id:USER},access_token:"token"}),invoke:async()=>({protocol:"episode-playlist-sync/v1",operation_id:OP,status:"acknowledged",revision:0,playlist_id:PLAYLIST})}));
});
