const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"];

/**
 * Creates an application-facing queue runtime. The lifecycle and its identity
 * binding capability live inside this closure and are never returned.
 * Only auth.getUser() may establish the owner identity.
 *
 * This is an in-memory identity gate, not a replacement for server auth/RLS.
 */
export function createAuthenticatedPlaylistQueueRuntime({
 auth,queue,featureEnabled=false,schedule=fn=>setTimeout(fn,0)
}={}){
 if(!auth||typeof auth.getUser!=="function"||typeof auth.onAuthStateChange!=="function")throw new TypeError("Supabase Auth getUser and onAuthStateChange are required");
 if(!queue||typeof queue.list!=="function")throw new TypeError("offline queue required");
 if(typeof featureEnabled!=="boolean"||typeof schedule!=="function")throw new TypeError("invalid runtime options");

 // Private lifecycle state and capability: neither object nor bind function escapes.
 let activeUserId=null;
 const lifecycle={
  bindFromVerifiedAuth(userId){if(typeof userId!=="string"||!UUID.test(userId))throw new Error("verified Auth identity required");activeUserId=userId;},
  signOut(){activeUserId=null;},
  canSynchronize(){return featureEnabled===true&&activeUserId!==null;}
 };
 let generation=0,started=false,subscription=null,state="stopped",verificationTail=Promise.resolve();
 function lock(next="signed_out"){generation++;activeUserId=null;state=next;lifecycle.signOut();}
 async function verify(ticket){
  try{
   const result=await auth.getUser();
   if(ticket!==generation||!started)return Object.freeze({state:"stale"});
   const user=result?.data?.user;
   if(result?.error||!user||typeof user.id!=="string"||!UUID.test(user.id)){
    lock("signed_out");return Object.freeze({state:"signed_out"});
   }
   lifecycle.bindFromVerifiedAuth(user.id);
   if(ticket!==generation||!started){lifecycle.signOut();return Object.freeze({state:"stale"});}
   state="verified";
   return Object.freeze({state,userId:activeUserId});
  }catch{
   lifecycle.signOut();
   if(ticket===generation&&started){generation++;activeUserId=null;state="signed_out";}
   return Object.freeze({state:"signed_out"});
  }
 }
 function enqueue(ticket){
  const task=verificationTail.then(()=>verify(ticket));
  verificationTail=task.catch(()=>{});
  return task;
 }
 function scheduleVerification(){
  const ticket=++generation;activeUserId=null;state="verifying";lifecycle.signOut();
  schedule(()=>{void enqueue(ticket);});
 }
 function onAuthEvent(event){
  if(!started)return;
  if(event==="SIGNED_OUT"){lock("signed_out");return;}
  // Ignore callback session/user data; re-read the authoritative user.
  scheduleVerification();
 }
 return Object.freeze({
  async start(){
   if(started)return Object.freeze({state,userId:activeUserId});
   started=true;state="verifying";
   try{
    const result=auth.onAuthStateChange(event=>onAuthEvent(event));
    subscription=result?.data?.subscription||result?.subscription||null;
    if(result?.error)throw result.error;
   }catch{lock("signed_out");started=false;state="stopped";return Object.freeze({state:"signed_out"});}
   const ticket=++generation;return enqueue(ticket);
  },
  stop(){
   if(!started)return Object.freeze({state:"stopped"});
   lock("signed_out");started=false;
   try{subscription?.unsubscribe?.();}catch{}
   subscription=null;state="stopped";return Object.freeze({state});
  },
  getState(){return Object.freeze({state,userId:activeUserId});},
  canSynchronize(){return lifecycle.canSynchronize();},
  async diagnostics(){
   const ownerAtStart=activeUserId,ticketAtStart=generation;
   const locked=()=>Object.freeze({state:"locked",feature_enabled:featureEnabled,total:0,counts:Object.freeze(Object.fromEntries(STATES.map(s=>[s,0])))});
   if(!ownerAtStart)return locked();
   const records=await queue.list({ownerId:ownerAtStart});
   // A slow storage read must not publish data after sign-out or account switch.
   if(ticketAtStart!==generation||ownerAtStart!==activeUserId||!started)return locked();
   const counts=Object.fromEntries(STATES.map(s=>[s,0]));
   for(const record of records){if(!record||!STATES.includes(record.status))throw new Error("queue contains an invalid status");counts[record.status]++;}
   return Object.freeze({state:"ready",feature_enabled:featureEnabled,total:records.length,counts:Object.freeze(counts)});
  }
 });
}
