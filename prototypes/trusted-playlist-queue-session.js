import {createPlaylistQueueLifecycle} from "./playlist-queue-lifecycle.js";
import {createSupabaseQueueIdentityBridge} from "./supabase-queue-identity-bridge.js";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Secure composition root for the queue prototype.
 * The identity setter and bridge adapter remain inside this closure. The
 * returned public API deliberately contains no bind/set identity capability.
 */
export function createTrustedPlaylistQueueSession({auth,queue,featureEnabled=false,schedule}={}){
 let verifiedUserId=null;
 const lifecycle=createPlaylistQueueLifecycle({
  queue,
  featureEnabled,
  getVerifiedUserId:()=>verifiedUserId
 });
 const privateIdentitySink=Object.freeze({
  async bindVerifiedAccount({userId,verified}={}){
   if(verified!==true||typeof userId!=="string"||!UUID.test(userId))throw new Error("trusted Auth verification required");
   verifiedUserId=userId;
   return Object.freeze({state:"bound"});
  },
  signOut(){verifiedUserId=null;return Object.freeze({state:"signed_out"});}
 });
 const bridge=createSupabaseQueueIdentityBridge({auth,lifecycle:privateIdentitySink,schedule});
 return Object.freeze({
  start:()=>bridge.start(),
  stop:()=>bridge.stop(),
  getState:()=>bridge.getState(),
  getAccountState:()=>lifecycle.getAccountState(),
  diagnostics:()=>lifecycle.diagnostics(),
  canSynchronize:()=>lifecycle.canSynchronize(),
  assertCanSynchronize:()=>lifecycle.assertCanSynchronize()
 });
}
