import assert from "node:assert/strict";
import {createAuthenticatedPlaylistLifecycle} from "../../prototypes/authenticated-playlist-lifecycle.js";
const A="10000000-0000-4000-8000-000000000001",B="10000000-0000-4000-8000-000000000002";
function harness({fail=0,storageFail=false}={}){
 let user=A,callback,unsubscribed=false,closed=false,next=0;const jobs=new Map();
 const auth={
  async getUser(){if(fail){fail--;throw new Error("synthetic auth outage");}return {data:{user:{id:user}},error:null};},
  onAuthStateChange(fn){callback=fn;return {data:{subscription:{unsubscribe(){unsubscribed=true;}}}};}
 };
 const channel={listeners:new Set(),postMessage(message){for(const fn of this.listeners)fn({data:message});},addEventListener(_,fn){this.listeners.add(fn);},removeEventListener(_,fn){this.listeners.delete(fn);},close(){closed=true;}};
 const queue={async list({ownerId}){if(storageFail)throw new Error("synthetic storage failure");return [{ownerId,status:"queued"}];}};
 const lifecycle=createAuthenticatedPlaylistLifecycle({auth,queue,channel,nonce:"tab-a",scheduleRetry(fn){const id=++next;jobs.set(id,fn);return id;},cancelRetry(id){jobs.delete(id);},retryDelays:[1]});
 return {lifecycle,auth,jobs,setUser(v){user=v;},emit(e,s){callback?.(e,s);},get unsubscribed(){return unsubscribed;},get channelClosed(){return closed;}};
}
const h=harness();
assert.equal((await h.lifecycle.start()).userId,A);
assert.equal(h.lifecycle.canSynchronize(),false);
assert.equal((await h.lifecycle.diagnostics()).total,1);
h.setUser(B);await h.lifecycle.invalidate("ACCOUNT_CHANGED");
assert.equal(h.lifecycle.getState().userId,B);
assert.equal((await h.lifecycle.diagnostics()).total,1);
h.lifecycle.close();assert.equal(h.unsubscribed,true);assert.equal(h.channelClosed,true);
assert.equal(h.lifecycle.getState().userId,null);
assert.equal((await h.lifecycle.diagnostics()).reason,"lifecycle_stopped");

const transient=harness({fail:1});
assert.equal((await transient.lifecycle.start()).state,"signed_out");
assert.equal(transient.jobs.size,1,"Auth failure schedules one bounded retry");
const [retryId,retry]=transient.jobs.entries().next().value;transient.jobs.delete(retryId);retry();
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(transient.lifecycle.getState().userId,A,"retry emits only an Auth signal and re-verifies");
assert.equal(transient.lifecycle.getRecoveryState().attempt,0);
transient.lifecycle.close();

const broken=harness({storageFail:true});
await broken.lifecycle.start();
const diagnostics=await broken.lifecycle.diagnostics();
assert.equal(diagnostics.state,"locked");
assert.equal(diagnostics.reason,"storage_unavailable");
assert.equal(diagnostics.total,0);
assert.equal(broken.lifecycle.hasStorageError(),true);
broken.lifecycle.close();
console.log("PASS phase 3.206: composed lifecycle, account switch, bounded Auth retry, storage fail-closed diagnostics, teardown");
