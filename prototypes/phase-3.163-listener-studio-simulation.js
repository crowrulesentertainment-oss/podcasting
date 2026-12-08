import {buildEpisodePlaylistOperation,sendEpisodePlaylistOperation} from "./episode-playlist-sync-boundary.js";

const STORE_KEY="crowrules-phase3163-sim-server-v1";
const QUEUE_KEY="crowrules-phase3163-sim-queue-v1";
const OWNER_A="31630000-0000-4000-8000-000000000001";
const OWNER_B="31630000-0000-4000-8000-000000000002";
let storageOverride=null;
const storage=()=>storageOverride||globalThis.localStorage;
export function setSimulationStorage(value){storageOverride=value;}
const EPISODES=[
 {id:"31632000-0000-4000-8000-000000000001",title:"The Sound of Tacoma",published:true},
 {id:"31632000-0000-4000-8000-000000000002",title:"Behind the Mic",published:true},
 {id:"31632000-0000-4000-8000-000000000003",title:"Community Voices",published:true},
 {id:"31632000-0000-4000-8000-000000000004",title:"Unreleased Demo",published:false}
];
const parse=(value,fallback)=>{try{return JSON.parse(value)||fallback;}catch{return fallback;}};
function readServer(){return parse(storage().getItem(STORE_KEY),{playlists:{},ledger:{}});}
function writeServer(server){storage().setItem(STORE_KEY,JSON.stringify(server));}
function readQueue(){return parse(storage().getItem(QUEUE_KEY),[]);}
function writeQueue(queue){storage().setItem(QUEUE_KEY,JSON.stringify(queue));}
function responseAck(operationId,playlist){return {protocol:"episode-playlist-sync/v1",operation_id:operationId,status:"acknowledged",revision:playlist.revision,playlist_id:playlist.id};}
function snapshot(playlist){return {playlist_id:playlist.id,name:playlist.name,description:playlist.description,is_public:playlist.is_public,ordered_episode_ids:playlist.episode_ids.slice()};}
function makeServer(){
 return {
  invoke:async function({accessToken,operation}){
   if(!accessToken)throw new Error("Simulation requires an ephemeral session token");
   const state=readServer();const owner=globalThis.simOwner;const ledgerKey=owner+":"+operation.operation_id;
   const prior=state.ledger[ledgerKey];const request=JSON.stringify(operation);
   if(prior){if(prior.request!==request)throw new Error("idempotency_key_reused");return prior.response;}
   let playlist;
   if(operation.action==="playlist.create"){
    const id=crypto.randomUUID();
    playlist={id:id,owner:owner,name:operation.payload.name,description:operation.payload.description,is_public:operation.payload.is_public,revision:1,deleted_at:null,episode_ids:[]};
    state.playlists[id]=playlist;
    const response=responseAck(operation.operation_id,playlist);
    state.ledger[ledgerKey]={request:request,response:response};writeServer(state);return response;
   }
   playlist=state.playlists[operation.playlist_id];
   if(!playlist||playlist.owner!==owner)throw new Error("forbidden_or_not_found");
   if(playlist.deleted_at)throw new Error("playlist_deleted");
   if(playlist.revision!==operation.expected_revision){
    return {protocol:"episode-playlist-sync/v1",operation_id:operation.operation_id,status:"conflict",revision:playlist.revision,server_snapshot:snapshot(playlist)};
   }
   const p=operation.payload;let changed=false;
   if(operation.action==="playlist.update"){
    changed=playlist.name!==p.name||playlist.description!==p.description||playlist.is_public!==p.is_public;
    if(changed){playlist.name=p.name;playlist.description=p.description;playlist.is_public=p.is_public;}
   }else if(operation.action==="episode.add"){
    const episode=EPISODES.find(e=>e.id===p.episode_id&&e.published);
    if(!episode)throw new Error("episode_unavailable");
    if(!playlist.episode_ids.includes(p.episode_id)){
     if(playlist.episode_ids.length>=500)throw new Error("playlist_capacity_reached");
     playlist.episode_ids.push(p.episode_id);changed=true;
    }
   }else if(operation.action==="episode.remove"){
    const next=playlist.episode_ids.filter(id=>id!==p.episode_id);
    changed=next.length!==playlist.episode_ids.length;playlist.episode_ids=next;
   }else if(operation.action==="episode.reorder"){
    if(p.ordered_episode_ids.length!==playlist.episode_ids.length||new Set(p.ordered_episode_ids).size!==playlist.episode_ids.length||p.ordered_episode_ids.some(id=>!playlist.episode_ids.includes(id)))throw new Error("reorder_membership_mismatch");
    changed=p.ordered_episode_ids.some((id,i)=>id!==playlist.episode_ids[i]);playlist.episode_ids=p.ordered_episode_ids.slice();
   }else if(operation.action==="playlist.delete"){
    playlist.deleted_at=new Date().toISOString();changed=true;
   }
   if(changed)playlist.revision++;
   const response=responseAck(operation.operation_id,playlist);
   state.ledger[ledgerKey]={request:request,response:response};writeServer(state);
   if(globalThis.simDropNextResponse){globalThis.simDropNextResponse=false;throw new Error("SIMULATED: server committed, response was lost. Retry the same operation ID.");}
   return response;
  }
 };
}
function queueOperation(owner,operation){
 const queue=readQueue();queue.push({owner:owner,operation:operation,status:"pending",created_at:new Date().toISOString()});writeQueue(queue);return queue;
}
async function sendQueued(index){
 const queue=readQueue();const item=queue[index];if(!item)throw new Error("Queued operation not found");
 const server=makeServer();
 const result=await sendEpisodePlaylistOperation({
  operation:item.operation,expectedUserId:item.owner,
  getSession:async()=>({user:{id:globalThis.simOwner},access_token:"synthetic-session-token"}),
  invoke:server.invoke
 });
 if(result.status==="acknowledged"){
  item.status="acknowledged";item.result=result;item.completed_at=new Date().toISOString();
  if(item.operation.action!=="playlist.create"){
   for(let next=index+1;next<queue.length;next++){
    const pending=queue[next];
    if(pending.owner===item.owner&&pending.status==="pending"&&pending.operation.action!=="playlist.create"&&pending.operation.playlist_id===result.playlist_id){
     pending.operation=buildEpisodePlaylistOperation({operation_id:pending.operation.operation_id,action:pending.operation.action,playlist_id:result.playlist_id,expected_revision:result.revision,payload:pending.operation.payload});
    }
   }
  }
 }else{
  item.status="conflict";item.result=result;item.reviewed=false;
 }
 queue[index]=item;writeQueue(queue);return result;
}
export const Simulation={OWNER_A,OWNER_B,EPISODES,setSimulationStorage,readServer,writeServer,readQueue,writeQueue,queueOperation,sendQueued,makeServer,buildEpisodePlaylistOperation};
