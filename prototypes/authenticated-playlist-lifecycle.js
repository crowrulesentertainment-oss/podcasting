import {createAuthenticatedPlaylistQueueRuntime} from "./authenticated-playlist-queue-runtime.js";
import {createCrossTabAuthInvalidationCoordinator} from "./cross-tab-auth-invalidation.js";
import {createAuthRecoveryBackoff} from "./auth-recovery-backoff.js";

const STATES=["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"];

/**
 * Owns one isolated Auth/runtime/cross-tab/recovery lifecycle.
 * Auth identity is still established exclusively by auth.getUser().
 * The returned adapter never enables queue synchronization.
 */
export function createAuthenticatedPlaylistLifecycle({
 auth,queue,channel,nonce,featureEnabled=false,
 scheduleRetry=(fn,delay)=>setTimeout(fn,delay),
 cancelRetry=handle=>clearTimeout(handle),
 retryDelays=[250,1000,4000]
}={}){
 if(!auth||typeof auth.getUser!=="function"||typeof auth.onAuthStateChange!=="function")throw new TypeError("Supabase Auth client required");
 if(!queue||typeof queue.list!=="function")throw new TypeError("queue adapter required");
 if(!channel||typeof channel.postMessage!=="function"||typeof channel.addEventListener!=="function")throw new TypeError("BroadcastChannel-compatible channel required");
 let authListener=null,closed=false,lastStorageError=false;
 const recovery=createAuthRecoveryBackoff({
  schedule:scheduleRetry,cancel:cancelRetry,delays:retryDelays,
  onRetry(){
   if(closed)return;
   try{authListener?.("TOKEN_REFRESHED",null);}catch{}
  }
 });
 const wrappedAuth={
  async getUser(...args){
   try{
    const result=await auth.getUser(...args);
    if(result?.error)recovery.fail();else recovery.recover();
    return result;
   }catch(error){recovery.fail();throw error;}
  },
  onAuthStateChange(listener){
   authListener=listener;
   return auth.onAuthStateChange((event,session)=>{
    if(event==="SIGNED_OUT")recovery.stop();
    else recovery.recover();
    listener(event,session);
   });
  }
 };
 const runtime=createAuthenticatedPlaylistQueueRuntime({auth:wrappedAuth,queue,featureEnabled:false});
 const coordinator=createCrossTabAuthInvalidationCoordinator({runtime,channel,nonce});
 return Object.freeze({
  async start(){if(closed)return Object.freeze({state:"stopped",userId:null});return runtime.start();},
  async invalidate(event){
   if(closed)throw new Error("lifecycle is closed");
   if(event!=="SIGNED_OUT")recovery.recover();else recovery.stop();
   return coordinator.invalidate(event);
  },
  reportVerificationFailure(){if(closed)return Object.freeze({state:"stopped"});return recovery.fail();},
  async diagnostics(){
   if(closed)return Object.freeze({state:"locked",reason:"lifecycle_stopped",total:0,counts:Object.freeze(Object.fromEntries(STATES.map(s=>[s,0])))});
   try{const result=await runtime.diagnostics();lastStorageError=false;return result;}
   catch{
    lastStorageError=true;
    return Object.freeze({state:"locked",reason:"storage_unavailable",total:0,counts:Object.freeze(Object.fromEntries(STATES.map(s=>[s,0])))});
   }
  },
  getState(){return runtime.getState();},
  canSynchronize(){return false;},
  getRecoveryState(){return recovery.getState();},
  hasStorageError(){return lastStorageError;},
  close(){
   if(closed)return;
   closed=true;recovery.stop();coordinator.close();authListener=null;
  }
 });
}
