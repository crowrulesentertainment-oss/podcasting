import assert from "node:assert/strict";
import {createPlaylistQueueReadAdapter} from "../../prototypes/playlist-queue-read-adapter.js";
import {createPlaylistQueueLifecycle} from "../../prototypes/playlist-queue-lifecycle.js";

const A="40000000-0000-4000-8000-000000000001";
const B="40000000-0000-4000-8000-000000000002";
const OP="40000000-0000-4000-8000-000000000011";
const record=(owner_id=A)=>({
 owner_id,status:"queued",attempts:2,created_at:1,updated_at:2,
 operation:{operation_id:OP,protocol:"episode-playlist-sync/v1",action:"episode.add",playlist_id:B,episode_id:B,payload:{private:"do not expose"}},
 lease:{token:"secret-lease-token",worker_id:"private-worker",expires_at:9},
 server_snapshot:{private:"snapshot"},uncertain_reason:"private transport detail"
});
function fixture(){
 const queue={list:async()=>[]};
 const lifecycle=createPlaylistQueueLifecycle({queue,featureEnabled:true});
 return {queue,lifecycle};
}

{
 const {lifecycle}=fixture();let calls=0;
 const adapter=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(){calls++;return [record()];}}});
 const locked=await adapter.dashboard();
 assert.equal(locked.state,"locked");
 assert.equal(locked.total,0);
 assert.equal(calls,0,"signed-out state never reads source");
}
{
 const {lifecycle}=fixture();await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 let received;
 const adapter=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(args){received=args;return [record()];}}});
 const model=await adapter.dashboard();
 assert.deepEqual(received,{accountId:A},"source receives only lifecycle-derived identity");
 assert.equal(model.state,"ready");
 assert.equal(model.total,1);
 assert.equal(model.featureEnabled,false,"integration feature gate remains disabled");
 const serialized=JSON.stringify(model);
 for(const secret of ["owner_id","episode_id","payload","private","secret-lease-token","worker_id","server_snapshot","uncertain_reason"])
  assert.equal(serialized.includes(secret),false,"privacy-minimized model excludes "+secret);
 assert.equal(model.items[0].action,"episode.add");
}
{
 const {lifecycle}=fixture();await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 const adapter=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(){return [record(B)];}}});
 await assert.rejects(()=>adapter.dashboard(),/different account/,"mismatched account records fail closed");
}
{
 const {lifecycle}=fixture();await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 assert.throws(()=>createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(){return [];},async deleteQueue(){}}}),/only readQueueRecords/,"write-capable source rejected");
}
{
 const {lifecycle}=fixture();await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 const adapter=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(){return {records:[]};}}});
 await assert.rejects(()=>adapter.dashboard(),/record array/,"malformed response fails closed");
}
{
 const {lifecycle}=fixture();await lifecycle.bindVerifiedAccount({userId:A,verified:true});
 let calls=0;
 const adapter=createPlaylistQueueReadAdapter({lifecycle,source:{async readQueueRecords(){calls++;return [record()];}}});
 lifecycle.signOut();
 const model=await adapter.dashboard();
 assert.equal(model.state,"locked");
 assert.equal(calls,0,"sign-out prevents further source reads");
}
console.log("PASS Phase 3.183: signed-out lock, lifecycle-derived identity, owner mismatch rejection, privacy minimization, read-only capability boundary, malformed response rejection, sign-out lock, feature flag OFF");
