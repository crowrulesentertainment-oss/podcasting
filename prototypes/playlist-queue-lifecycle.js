const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"];
function requireAccount(userId,verified){if(verified!==true||!UUID.test(userId||""))throw new Error("a verified Supabase Auth user is required");}
/**
 * @param {{queue:{list:Function},featureEnabled?:boolean}} options
 * Listener Studio queue lifecycle gate.
 * The caller must derive userId from supabase.auth.getUser(), not getSession()
 * or user-editable metadata. This module never receives or stores access tokens.
 */
export function createPlaylistQueueLifecycle({queue,featureEnabled=false}={}){
 if(!queue||typeof queue.list!=="function")throw new TypeError("offline queue required");
 if(typeof featureEnabled!=="boolean")throw new TypeError("featureEnabled must be boolean");
 let activeUserId=null;
 return Object.freeze({
  async bindVerifiedAccount({userId,verified}={}){requireAccount(userId,verified);activeUserId=userId;return Object.freeze({state:"bound",userId});},
  signOut(){activeUserId=null;return Object.freeze({state:"signed_out"});},
  getAccountState(){return activeUserId?Object.freeze({state:"bound",userId:activeUserId}):Object.freeze({state:"signed_out"});},
  async diagnostics(){
   if(!activeUserId)return Object.freeze({state:"locked",feature_enabled:featureEnabled,counts:Object.freeze(Object.fromEntries(STATES.map(s=>[s,0]))),total:0});
   const records=await queue.list({ownerId:activeUserId});
   const counts=Object.fromEntries(STATES.map(s=>[s,0]));
   for(const r of records){if(!r||!STATES.includes(r.status))throw new Error("queue contains an invalid status");counts[r.status]++;}
   return Object.freeze({state:"ready",feature_enabled:featureEnabled,counts:Object.freeze(counts),total:records.length});
  },
  canSynchronize(){return featureEnabled===true&&activeUserId!==null;},
  assertCanSynchronize(){if(!featureEnabled)throw new Error("playlist offline synchronization is disabled");if(!activeUserId)throw new Error("verified account required before synchronization");return activeUserId;}
 });
}
