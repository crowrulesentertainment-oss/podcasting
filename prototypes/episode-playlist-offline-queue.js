const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TERMINAL=new Set(["acknowledged","conflict","blocked","discarded"]);
function fail(message){throw new TypeError(message);}
function clone(value){return structuredClone(value);}
function validateRecord(r){
 if(!r||!UUID.test(r.operation?.operation_id||""))fail("canonical operation required");
 if(!UUID.test(r.owner_id||""))fail("owner_id must be a UUID");
 if(typeof r.playlist_key!=="string"||!r.playlist_key.trim())fail("playlist_key required");
 if(!Number.isSafeInteger(r.sequence)||r.sequence<1)fail("sequence must be positive");
 if(!["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"].includes(r.status))fail("invalid status");
}
/** Store contract: transact must serialize callbacks atomically across tabs and persist before resolving. */
export function createMemoryQueueStore(){
 let state={records:[],nextSequence:1};let tail=Promise.resolve();
 return {transact(fn){const run=tail.then(async()=>{const draft=clone(state);const result=await fn(draft);state=draft;return clone(result);});tail=run.catch(()=>{});return run;},snapshot:()=>clone(state)};
}
export function createEpisodePlaylistOfflineQueue({store,now=()=>Date.now(),leaseMs=30000}){
 if(!store||typeof store.transact!=="function")fail("atomic store required");
 if(typeof now!=="function"||!Number.isSafeInteger(leaseMs)||leaseMs<1000)fail("invalid clock or lease duration");
 return Object.freeze({
  async enqueue({ownerId,playlistKey,operation}){
   if(!UUID.test(ownerId||""))fail("ownerId must be UUID");
   if(typeof playlistKey!=="string"||!playlistKey.trim())fail("playlistKey required");
   if(operation?.protocol!=="episode-playlist-sync/v1"||!UUID.test(operation.operation_id||""))fail("canonical operation required");
   return store.transact(s=>{const old=s.records.find(r=>r.operation.operation_id===operation.operation_id);
    if(old){if(old.owner_id!==ownerId||JSON.stringify(old.operation)!==JSON.stringify(operation))fail("operation_id reused with different owner or payload");return old;}
    const r={owner_id:ownerId,playlist_key:playlistKey,sequence:s.nextSequence++,operation:clone(operation),status:"queued",attempts:0,lease:null,created_at:now(),updated_at:now()};validateRecord(r);s.records.push(r);return r;});
  },
  async claimNext({ownerId,workerId}){
   if(!UUID.test(ownerId||"")||typeof workerId!=="string"||!workerId.trim())fail("verified owner and worker required");
   return store.transact(s=>{const t=now();for(const r of s.records)if(r.status==="claimed"&&r.lease?.expires_at<=t){r.status="queued";r.lease=null;}
    const candidates=s.records.filter(r=>r.owner_id===ownerId&&r.status==="queued").sort((a,b)=>a.sequence-b.sequence);
    const r=candidates.find(x=>!s.records.some(p=>p.owner_id===ownerId&&p.playlist_key===x.playlist_key&&p.sequence<x.sequence&&!TERMINAL.has(p.status)));
    if(!r)return null;const token=crypto.randomUUID();r.status="claimed";r.attempts++;r.lease={worker_id:workerId,token,expires_at:t+leaseMs};r.updated_at=t;return {record:r,leaseToken:token};});
  },
  async acknowledge({operationId,leaseToken,revision,playlistId}){
   return store.transact(s=>{const r=s.records.find(x=>x.operation.operation_id===operationId);
    if(!r||r.status!=="claimed"||r.lease?.token!==leaseToken||r.lease.expires_at<=now())fail("claim lease missing, expired, or superseded");
    if(!Number.isSafeInteger(revision)||revision<1||!UUID.test(playlistId||""))fail("invalid acknowledgement");
    if(r.operation.action!=="playlist.create"&&r.operation.playlist_id!==playlistId)fail("playlist identity mismatch");
    r.status="acknowledged";r.server_revision=revision;r.server_playlist_id=playlistId;r.lease=null;r.updated_at=now();return r;});
  },
  async markUncertain({operationId,leaseToken,reason="transport outcome unknown"}){
   return store.transact(s=>{const r=s.records.find(x=>x.operation.operation_id===operationId);
    if(!r||r.status!=="claimed"||r.lease?.token!==leaseToken)fail("claim lease mismatch");
    r.status="uncertain";r.uncertain_reason=String(reason).slice(0,240);r.lease=null;r.updated_at=now();return r;});
  },
  async retryUncertain({operationId,ownerId}){
   return store.transact(s=>{const r=s.records.find(x=>x.operation.operation_id===operationId);
    if(!r||r.owner_id!==ownerId||r.status!=="uncertain")fail("uncertain operation not found for account");
    r.status="queued";r.updated_at=now();return r;});
  },
  async resolveUncertain({operationId,ownerId,reconciliation}){
   return store.transact(s=>{const r=s.records.find(x=>x.operation.operation_id===operationId);
    if(!r||r.owner_id!==ownerId||r.status!=="uncertain")fail("uncertain operation not found for account");
    if(!reconciliation||reconciliation.authoritative!==true||reconciliation.operation_id!==operationId||JSON.stringify(reconciliation.operation)!==JSON.stringify(r.operation))fail("authoritative reconciliation for the exact operation is required");
    if(reconciliation.outcome==="unknown")return r;
    if(reconciliation.outcome==="not_committed"){r.status="queued";r.uncertain_reason=null;r.updated_at=now();return r;}
    if(reconciliation.outcome==="committed"){
     const {revision,playlistId}=reconciliation;
     if(!Number.isSafeInteger(revision)||revision<1||!UUID.test(playlistId||""))fail("committed reconciliation requires canonical playlist identity and revision");
     if(r.operation.action!=="playlist.create"&&r.operation.playlist_id!==playlistId)fail("reconciled playlist identity mismatch");
     r.status="acknowledged";r.server_revision=revision;r.server_playlist_id=playlistId;r.uncertain_reason=null;r.updated_at=now();return r;
    }
    fail("unsupported reconciliation outcome");
   });
  },
  async resolveConflict({operationId,ownerId,decision}){
   if(decision!=="discard_dependents")fail("explicit discard_dependents decision required");
   return store.transact(s=>{const r=s.records.find(x=>x.operation.operation_id===operationId);
    if(!r||r.owner_id!==ownerId||r.status!=="conflict")fail("conflict not found for account");
    let discarded=0;
    for(const later of s.records)if(later.owner_id===ownerId&&later.playlist_key===r.playlist_key&&later.status==="blocked"&&later.blocked_by===operationId){later.status="discarded";later.discarded_reason="explicit_conflict_resolution";later.updated_at=now();discarded++;}
    return {operation_id:operationId,decision,discarded};
   });
  },
  async recordConflict({operationId,leaseToken,revision,snapshot}){
   return store.transact(s=>{const r=s.records.find(x=>x.operation.operation_id===operationId);
    if(!r||r.status!=="claimed"||r.lease?.token!==leaseToken)fail("claim lease mismatch");
    if(!Number.isSafeInteger(revision)||revision<1||!snapshot||snapshot.playlist_id!==r.operation.playlist_id)fail("invalid conflict snapshot");
    r.status="conflict";r.server_revision=revision;r.server_snapshot=clone(snapshot);r.lease=null;r.updated_at=now();
    for(const later of s.records)if(later.owner_id===r.owner_id&&later.playlist_key===r.playlist_key&&later.sequence>r.sequence&&later.status==="queued"){later.status="blocked";later.blocked_by=operationId;later.updated_at=now();}
    return r;});
  },
  async list({ownerId}){if(!UUID.test(ownerId||""))fail("verified owner required");return store.transact(s=>s.records.filter(r=>r.owner_id===ownerId).sort((a,b)=>a.sequence-b.sequence));}
 });
}
