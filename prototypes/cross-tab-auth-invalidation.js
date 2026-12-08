const EVENTS=new Set(["SIGNED_OUT","ACCOUNT_CHANGED","SESSION_INVALIDATED"]);
const PROTOCOL="crowrules-auth-invalidation/v1";

/**
 * Cross-tab invalidation is a lock signal only. It never carries or trusts an
 * account ID, session, JWT, or other identity claim. Each tab re-verifies via
 * its own runtime/auth.getUser() before it can expose owner-scoped state.
 */
export function createCrossTabAuthInvalidationCoordinator({runtime,channel,nonce}={}){
 if(!runtime||typeof runtime.start!=="function"||typeof runtime.stop!=="function")throw new TypeError("authenticated runtime required");
 if(!channel||typeof channel.postMessage!=="function"||typeof channel.addEventListener!=="function")throw new TypeError("BroadcastChannel-compatible channel required");
 if(typeof nonce!=="string"||!nonce.trim())throw new TypeError("per-tab nonce required");
 let closed=false,tail=Promise.resolve();
 function receive(event){
  const message=event?.data;
  if(closed||!message||message.protocol!==PROTOCOL||!EVENTS.has(message.event)||typeof message.nonce!=="string"||message.nonce===nonce)return;
  // Lock synchronously before scheduling any re-verification work.
  runtime.stop();
  if(message.event!=="SIGNED_OUT"){
   const task=tail.then(()=>closed?undefined:runtime.start());
   tail=task.catch(()=>{});
  }
 }
 channel.addEventListener("message",receive);
 return Object.freeze({
  invalidate(event){
   if(closed||!EVENTS.has(event))throw new TypeError("unsupported auth invalidation event");
   runtime.stop();
   channel.postMessage({protocol:PROTOCOL,event,nonce});
   if(event!=="SIGNED_OUT"){
    const task=tail.then(()=>closed?undefined:runtime.start());
    tail=task.catch(()=>{});
    return task;
   }
   return Promise.resolve({state:"signed_out"});
  },
  close(){
   if(closed)return;
   closed=true;
   channel.removeEventListener?.("message",receive);
   channel.close?.();
   runtime.stop();
  }
 });
}
