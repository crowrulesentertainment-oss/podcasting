const STATES=["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function assert(condition,message){if(!condition)throw new TypeError(message);}
function safeTime(value){return Number.isFinite(value)?new Date(value).toISOString():null;}
function shortId(value){return typeof value==="string"&&UUID.test(value)?value.slice(0,8):null;}
/**
 * Builds an aggregate-first, privacy-minimized dashboard model.
 * Raw payloads, snapshots, owner IDs, lease tokens and free-form server data
 * are intentionally excluded from the returned view model.
 */
export function buildPlaylistQueueDashboard(records,{accountState="ready",featureEnabled=false}={}){
 assert(Array.isArray(records),"queue records must be an array");
 assert(["ready","locked"].includes(accountState),"invalid account state");
 const counts=Object.fromEntries(STATES.map(s=>[s,0]));
 const items=[];
 if(accountState==="locked")return Object.freeze({state:"locked",featureEnabled:false,total:0,counts:Object.freeze(counts),items:Object.freeze([])});
 for(const r of records){
  assert(r&&STATES.includes(r.status),"queue contains invalid record status");
  assert(UUID.test(r.operation?.operation_id||""),"queue contains invalid operation identity");
  counts[r.status]++;
  items.push(Object.freeze({
   operationId:r.operation.operation_id,
   operationLabel:shortId(r.operation.operation_id),
   action:typeof r.operation.action==="string"?r.operation.action:"unknown",
   playlistLabel:shortId(r.operation.playlist_id)||"new playlist",
   status:r.status,
   attempts:Number.isSafeInteger(r.attempts)?r.attempts:0,
   createdAt:safeTime(r.created_at),
   updatedAt:safeTime(r.updated_at),
   leaseExpiresAt:safeTime(r.lease?.expires_at),
   reason:r.status==="uncertain"?"Server outcome needs verification":r.status==="conflict"?"Playlist changed on the server":r.status==="blocked"?"Waiting for conflict resolution":r.status==="discarded"?"Explicitly discarded":null,
   availableActions:Object.freeze(r.status==="uncertain"?["reconcile"]:r.status==="conflict"?["review_discard_dependents"]:[])
  }));
 }
 items.sort((a,b)=>(b.updatedAt||"").localeCompare(a.updatedAt||""));
 return Object.freeze({state:"ready",featureEnabled:featureEnabled===true,total:records.length,counts:Object.freeze(counts),items:Object.freeze(items)});
}
/**
 * Guarded recovery actions. The lifecycle must be bound to a verified account.
 * Caller must present a deliberate typed confirmation matching the full ID.
 * This controller never sends network requests or fabricates server authority.
 */
export function createPlaylistQueueRecoveryController({queue,lifecycle}={}){
 assert(queue&&typeof queue.list==="function","queue required");
 assert(lifecycle&&typeof lifecycle.getAccountState==="function","account lifecycle required");
 async function account(){const state=lifecycle.getAccountState();assert(state?.state==="bound"&&UUID.test(state.userId||""),"verified account required");return state.userId;}
 function confirm(id,typed){assert(UUID.test(id||"")&&typed===id,"type the full operation ID to confirm this action");}
 return Object.freeze({
  async dashboard(){
   const userId=await account();
   const [records,life]=await Promise.all([queue.list({ownerId:userId}),lifecycle.diagnostics()]);
   return buildPlaylistQueueDashboard(records,{accountState:"ready",featureEnabled:life.feature_enabled===true});
  },
  async reconcile({operationId,typedConfirmation,reconciliation}){
   const ownerId=await account();confirm(operationId,typedConfirmation);
   assert(typeof queue.resolveUncertain==="function","queue reconciliation unavailable");
   return queue.resolveUncertain({operationId,ownerId,reconciliation});
  },
  async discardDependents({operationId,typedConfirmation}){
   const ownerId=await account();confirm(operationId,typedConfirmation);
   assert(typeof queue.resolveConflict==="function","conflict resolution unavailable");
   return queue.resolveConflict({operationId,ownerId,decision:"discard_dependents"});
  }
 });
}
