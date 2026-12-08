const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Bridges Supabase Auth's server-verified getUser() result into the local
 * playlist queue lifecycle. It never accepts a caller-supplied user ID and
 * never stores or returns a session or access token.
 *
 * schedule must defer work outside Supabase's synchronous auth callback lock.
 */
export function createSupabaseQueueIdentityBridge({auth,lifecycle,schedule=fn=>setTimeout(fn,0)}={}){
 if(!auth||typeof auth.getUser!=="function"||typeof auth.onAuthStateChange!=="function")throw new TypeError("Supabase Auth getUser and onAuthStateChange are required");
 if(!lifecycle||typeof lifecycle.bindVerifiedAccount!=="function"||typeof lifecycle.signOut!=="function")throw new TypeError("queue lifecycle is required");
 if(typeof schedule!=="function")throw new TypeError("schedule must be a function");
 let generation=0,started=false,subscription=null,state="stopped",activeUserId=null,verificationTail=Promise.resolve();
 function lock(next="signed_out"){
  generation++;activeUserId=null;state=next;lifecycle.signOut();
 }
 async function verifyCurrentUser(ticket){
  try{
   const result=await auth.getUser();
   if(ticket!==generation||!started)return Object.freeze({state:"stale"});
   const user=result?.data?.user;
   if(result?.error||!user||typeof user.id!=="string"||!UUID.test(user.id)){
    lock("signed_out");return Object.freeze({state:"signed_out"});
   }
   await lifecycle.bindVerifiedAccount({userId:user.id,verified:true});
   if(ticket!==generation||!started){lifecycle.signOut();return Object.freeze({state:"stale"});}
   activeUserId=user.id;state="verified";
   return Object.freeze({state,userId:activeUserId});
  }catch{
   // A lifecycle bind may mutate state and then reject. Always re-lock on
   // failure, including stale generations; queued verifications are serialized.
   try{lifecycle.signOut();}catch{}
   if(ticket===generation&&started){generation++;activeUserId=null;state="signed_out";}
   return Object.freeze({state:"signed_out"});
  }
 }
 function enqueueVerification(ticket){
  const task=verificationTail.then(()=>verifyCurrentUser(ticket));
  verificationTail=task.catch(()=>{});
  return task;
 }
 function scheduleVerification(){
  const ticket=++generation;
  activeUserId=null;state="verifying";lifecycle.signOut();
  schedule(()=>{void enqueueVerification(ticket);});
 }
 function onAuthEvent(event){
  if(!started)return;
  if(event==="SIGNED_OUT"){lock("signed_out");return;}
  // Never trust the session/user object passed to this callback. Defer
  // getUser() until the callback has returned and Supabase's auth lock is free.
  scheduleVerification();
 }
 return Object.freeze({
  async start(){
   if(started)return Object.freeze({state,userId:activeUserId});
   started=true;state="verifying";
   try{
    const result=auth.onAuthStateChange((event)=>onAuthEvent(event));
    subscription=result?.data?.subscription||result?.subscription||null;
    if(result?.error)throw result.error;
   }catch{
    lock("signed_out");started=false;state="stopped";
    return Object.freeze({state:"signed_out"});
   }
   const ticket=++generation;
   return enqueueVerification(ticket);
  },
  stop(){
   if(!started)return Object.freeze({state:"stopped"});
   lock("signed_out");started=false;
   try{subscription?.unsubscribe?.();}catch{}
   subscription=null;state="stopped";
   return Object.freeze({state});
  },
  getState(){return Object.freeze({state,userId:activeUserId});}
 });
}
