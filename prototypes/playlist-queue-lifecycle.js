const STATES=["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"];

/**
 * Read-only queue lifecycle surface. Identity is supplied by a private
 * provider owned by the trusted session composition; this object exposes no
 * bind/set identity method.
 */
export function createPlaylistQueueLifecycle({queue,featureEnabled=false,getVerifiedUserId=()=>null}={}){
 if(!queue||typeof queue.list!=="function")throw new TypeError("offline queue required");
 if(typeof featureEnabled!=="boolean")throw new TypeError("featureEnabled must be boolean");
 if(typeof getVerifiedUserId!=="function")throw new TypeError("identity provider must be a function");
 function activeUserId(){const id=getVerifiedUserId();return typeof id==="string"&&id.length?id:null;}
 return Object.freeze({
  getAccountState(){const id=activeUserId();return id?Object.freeze({state:"bound",userId:id}):Object.freeze({state:"signed_out"});},
  async diagnostics(){
   const id=activeUserId();
   if(!id)return Object.freeze({state:"locked",feature_enabled:featureEnabled,counts:Object.freeze(Object.fromEntries(STATES.map(s=>[s,0]))),total:0});
   const records=await queue.list({ownerId:id});
   const counts=Object.fromEntries(STATES.map(s=>[s,0]));
   for(const r of records){if(!r||!STATES.includes(r.status))throw new Error("queue contains an invalid status");counts[r.status]++;}
   return Object.freeze({state:"ready",feature_enabled:featureEnabled,counts:Object.freeze(counts),total:records.length});
  },
  canSynchronize(){return featureEnabled===true&&activeUserId()!==null;},
  assertCanSynchronize(){const id=activeUserId();if(!featureEnabled)throw new Error("playlist offline synchronization is disabled");if(!id)throw new Error("verified account required before synchronization");return id;}
 });
}
