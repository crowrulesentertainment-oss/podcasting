import {assert,assertEquals,assertRejects} from "jsr:@std/assert";
import {buildEpisodePlaylistOperation,sendEpisodePlaylistOperation} from "../../prototypes/episode-playlist-sync-boundary.js";
const opId="123e4567-e89b-42d3-a456-426614174000";
const ownerId="123e4567-e89b-42d3-a456-426614174099";
const playlistId="123e4567-e89b-42d3-a456-426614174010";
const episodeA="123e4567-e89b-42d3-a456-426614174001";
const episodeB="123e4567-e89b-42d3-a456-426614174002";
const metadata={name:"Compatibility test",description:null,is_public:false};
const actions=[
 {action:"playlist.create",payload:metadata},
 {action:"playlist.update",playlist_id:playlistId,expected_revision:1,payload:metadata},
 {action:"episode.add",playlist_id:playlistId,expected_revision:1,payload:{episode_id:episodeA}},
 {action:"episode.remove",playlist_id:playlistId,expected_revision:1,payload:{episode_id:episodeA}},
 {action:"episode.reorder",playlist_id:playlistId,expected_revision:1,payload:{ordered_episode_ids:[episodeA,episodeB]}},
 {action:"playlist.delete",playlist_id:playlistId,expected_revision:1,payload:{}}
];
const build=(item:{action:string;payload:Record<string,unknown>;playlist_id?:string;expected_revision?:number},operation_id=opId)=>buildEpisodePlaylistOperation({operation_id,...item});
const session=async()=>({user:{id:ownerId},access_token:"synthetic-token"});
function assertRejectsSync(fn:()=>unknown){let rejected=false;try{fn();}catch{rejected=true;}assert(rejected,"expected malformed input to be rejected");}
Deno.test("Phase 3.154 all six request envelopes match protocol v1",()=>{
 for(const item of actions){
  const operation=build(item);
  assertEquals(operation.protocol,"episode-playlist-sync/v1");
  assertEquals(operation.action,item.action);
  assertEquals(Object.hasOwn(operation,"playlist_id"),item.action!=="playlist.create");
  assert(!("owner_id" in operation));assert(!("user_id" in operation));
 }
});
Deno.test("Phase 3.156 metadata payloads require all three canonical fields",()=>{
 for(const action of ["playlist.create","playlist.update"]){
  const base=actions.find(item=>item.action===action)!;
  for(const payload of [
   {name:"Missing description",is_public:false},
   {name:"Missing visibility",description:null},
   {description:null,is_public:false},
   {name:"Explicit undefined",description:undefined,is_public:false}
  ])assertRejectsSync(()=>build({...base,payload}));
  assertEquals(Object.keys(build({...base,payload:metadata})).filter(key=>!["protocol","operation_id","action","playlist_id","expected_revision"].includes(key)).sort(),["description","is_public","name"]);
 }
});
Deno.test("Phase 3.154 deterministic malformed-input corpus fails closed",()=>{
 const badIds=["","not-a-uuid","00000000-0000-0000-0000-000000000000","123e4567-e89b-02d3-a456-426614174000","123e4567-e89b-42d3-a456-42661417400z"];
 for(const id of badIds)assertRejectsSync(()=>build(actions[0],id));
 const revisions=[0,-1,1.5,Number.MAX_SAFE_INTEGER+1,null,"1",NaN,Infinity];
 for(const revision of revisions)assertRejectsSync(()=>build({...actions[2],expected_revision:revision as number}));
 const badPayloads=[
  {...metadata,owner_id:playlistId},{...metadata,name:" ".repeat(61)},{...metadata,name:"x".repeat(61)},
  {...metadata,description:"x".repeat(501)},{...metadata,is_public:"false"},
  {episode_id:"bad"},{ordered_episode_ids:[episodeA,episodeA]},
  {ordered_episode_ids:Array.from({length:501},()=>episodeA)}
 ];
 for(const payload of badPayloads){
  const action="episode_id" in payload?"episode.add":"ordered_episode_ids" in payload?"episode.reorder":"playlist.update";
  const base=actions.find(x=>x.action===action)!;
  assertRejectsSync(()=>build({...base,payload}));
 }
});
Deno.test("Phase 3.154 accepts only canonical acknowledgement envelopes",async()=>{
 for(const item of actions){
  const operation=build(item);
  const response={protocol:"episode-playlist-sync/v1",operation_id:opId,status:"acknowledged",revision:2,playlist_id:playlistId};
  const result=await sendEpisodePlaylistOperation({operation,expectedUserId:ownerId,getSession:session,invoke:async()=>response});
  if(!result||result.status!=="acknowledged")throw new Error("expected canonical acknowledgement");
  assertEquals(result.revision,2);assertEquals(result.playlist_id,playlistId);
 }
});
Deno.test("Phase 3.154 rejects missing protocol, zero revision, mismatched playlist and extra response fields",async()=>{
 const operation=build(actions[1]);
 const valid={protocol:"episode-playlist-sync/v1",operation_id:opId,status:"acknowledged",revision:2,playlist_id:playlistId};
 const malformed=[{...valid,protocol:undefined},{...valid,revision:0},{...valid,playlist_id:episodeA},{...valid,debug:"unexpected"},{...valid,operation_id:episodeA}];
 for(const response of malformed)await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:ownerId,getSession:session,invoke:async()=>response}));
});
Deno.test("Phase 3.154 conflict snapshots match canonical shape and membership constraints",async()=>{
 const operation=build(actions[2]);
 const snapshot={playlist_id:playlistId,name:"Saved",description:null,is_public:false,ordered_episode_ids:[episodeA,episodeB]};
 const good={protocol:"episode-playlist-sync/v1",operation_id:opId,status:"conflict",revision:3,server_snapshot:snapshot};
 const result=await sendEpisodePlaylistOperation({operation,expectedUserId:ownerId,getSession:session,invoke:async()=>good});
 if(!result||result.status!=="conflict")throw new Error("expected canonical conflict");
 const badSnapshots=[
  {...snapshot,playlist_id:episodeA},{...snapshot,ordered_episode_ids:[episodeA,episodeA]},
  {...snapshot,ordered_episode_ids:["bad"]},{...snapshot,extra:true},{...snapshot,name:""},{...snapshot,is_public:"false"}
 ];
 for(const bad of badSnapshots)await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:ownerId,getSession:session,invoke:async()=>({...good,server_snapshot:bad})}));
});
Deno.test("Phase 3.154 transport uncertainty remains a single attempt",async()=>{
 const operation=build(actions[5]);let calls=0;
 await assertRejects(()=>sendEpisodePlaylistOperation({operation,expectedUserId:ownerId,getSession:session,invoke:async()=>{calls++;throw new Error("synthetic timeout");}}));
 assertEquals(calls,1);
});
