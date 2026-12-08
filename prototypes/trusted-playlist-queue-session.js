import {createSupabaseQueueIdentityBridge} from "./supabase-queue-identity-bridge.js";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"];

/**
 * Secure composition root for the queue prototype.
 * The identity setter, lifecycle, and bridge adapter stay inside this
 * closure. The public API intentionally has no identity-binding capability.
 */
export function createTrustedPlaylistQueueSession({auth,queue,featureEnabled=false,schedule}={}){
 if(!queue||typeof queue.list!=="function")throw new TypeError("offline queue required");
 if(typeof featureEnabled!=="boolean")throw new TypeError("featureEnabled must be boolean");
 let verifiedUserId=null;
 const lifecycle=Object.freeze({
  async bindVerifiedAccount({userId,verified}={}){
   if(verified!==true||typeof userId!=="string"||!UUID.test(userId))throw new Error("trusted Auth verification required");
   verifiedUserId=userId;
   return Object.freeze({state:"bound"});
  },
  signOut(){verifiedUserId=null;return Object.freeze({state:"signed_out"});}
 });
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle,schedule});
 function getAccountState(){return verifiedUserId?Object.freeze({state:"bound",userId:verifiedUserId}):Object.freeze({state:"signed_out"});}
 async function diagnostics(){
  if(!verifiedUserId)return Object.freeze({state:"locked",feature_enabled:featureEnabled,counts:Object.freeze(Object.fromEntries(STATES.map(s=>[s,0]))),total:0});
  const records=await queue.list({ownerId:verifiedUserId});
  const counts=Object.fromEntries(STATES.map(s=>[s,0]));
  for(const record of records){if(!record||!STATES.includes(record.status))throw new Error("queue contains an invalid status");counts[record.status]++;}
  return Object.freeze({state:"ready",feature_enabled:featureEnabled,counts:Object.freeze(counts),total:records.length});
 }
 function canSynchronize(){return featureEnabled===true&&verifiedUserId!==null;}
 function assertCanSynchronize(){if(!featureEnabled)throw new Error("playlist offline synchronization is disabled");if(!verifiedUserId)throw new Error("verified account required before synchronization");return verifiedUserId;}
 return Object.freeze({
  start:()=>bridge.start(),
  stop:()=>bridge.stop(),
  getState:()=>bridge.getState(),
  getAccountState,
  diagnostics,
  canSynchronize,
  assertCanSynchronize
 });
}
