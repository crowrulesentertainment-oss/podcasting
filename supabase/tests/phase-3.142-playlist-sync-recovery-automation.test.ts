import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { planPlaylistSyncRecovery, executeApprovedPlaylistRecovery } from "../../prototypes/playlist-sync-recovery-automation.js";
const records=[
 {status:"pending",action:"episode.add",attempts:0},
 {status:"failed",action:"episode.reorder",attempts:2,errorCategory:"network"},
 {status:"failed",action:"playlist.update",attempts:1,errorCategory:"permission"},
 {status:"conflict",action:"playlist.update",attempts:1},
 {status:"held",action:"episode.remove",attempts:0,dependsOnIndex:3},
 {status:"synced",action:"playlist.create",attempts:1}
];
Deno.test("Phase 3.142 previews safe actions and blocks unsafe recovery states",()=>{
 const plan=planPlaylistSyncRecovery({records,online:true,now:"2026-12-08T08:00:00Z"});
 assertEquals(plan.actions.map(x=>x.kind),["resume_pending","retry_failed","review_conflict"]);
 assertEquals(plan.blocked.length,2);
 assertEquals(plan.blocked[0].reason,"Error category is not safe for automatic retry");
 assertEquals(plan.blocked[1].reason,"dependency_not_acknowledged");
 assertEquals(plan.executionPolicy.automaticExecution,false);
 assert(plan.actions.every(x=>x.requiresExplicitApproval && x.requiresFreshState));
});
Deno.test("offline preview never recommends retrying transient failures",()=>{
 const plan=planPlaylistSyncRecovery({records:[{status:"failed",attempts:1,errorCategory:"network"}],online:false});
 assertEquals(plan.actions.length,0);
 assertEquals(plan.blocked[0].reason,"Browser is offline; wait for connectivity");
});
Deno.test("invalid dependencies fail closed and do not expose source identifiers",()=>{
 const plan=planPlaylistSyncRecovery({records:[{id:"private",status:"pending",dependsOnIndex:9}]});
 assertEquals(plan.actions.length,0);
 assertEquals(plan.blocked[0].reason,"invalid_dependency");
 assert(!JSON.stringify(plan).includes("private"));
});
Deno.test("declined confirmation and stale owner/revision do not execute",async()=>{
 const plan=planPlaylistSyncRecovery({records:[{status:"pending"}]});
 let calls=0;
 const common={plan,actionRef:"recovery-1",revalidate:async()=>({current:true,ownerVerified:true,revisionVerified:true,operationId:"stable-id"}),execute:async()=>{calls++;}};
 assertEquals((await executeApprovedPlaylistRecovery({...common,confirm:async()=>false})).status,"cancelled");
 assertEquals((await executeApprovedPlaylistRecovery({...common,confirm:async()=>true,revalidate:async()=>({current:true,ownerVerified:false,revisionVerified:true,operationId:"stable-id"})})).status,"stale_or_unverified");
 assertEquals(calls,0);
});
Deno.test("execution requires explicit approval, fresh verification, and stable operation ID",async()=>{
 const plan=planPlaylistSyncRecovery({records:[{status:"pending"}]});
 let submitted: {operationId:string,expectedRevision?:number}|undefined;
 const result=await executeApprovedPlaylistRecovery({
  plan,actionRef:"recovery-1",confirm:async()=>true,
  revalidate:async()=>({current:true,ownerVerified:true,revisionVerified:true,operationId:"stable-op-1",expectedRevision:7}),
  execute:async (input:{operationId:string,expectedRevision?:number})=>{submitted=input;return {accepted:true};}
 });
 assertEquals(result.status,"submitted");
 assertEquals(submitted?.operationId,"stable-op-1");
 assertEquals(submitted?.expectedRevision,7);
});
Deno.test("missing adapters and unknown action references never execute",async()=>{
 const plan=planPlaylistSyncRecovery({records:[{status:"pending"}]});
 assertEquals((await executeApprovedPlaylistRecovery({plan,actionRef:"bad"})).status,"rejected");
 assertEquals((await executeApprovedPlaylistRecovery({plan,actionRef:"recovery-1",confirm:async()=>true})).reason,"required_adapter_missing");
});

Deno.test("Phase 3.142 dashboard exposes preview only and remains disconnected from live services",async()=>{
 const html=await Deno.readTextFile(new URL("../../prototypes/playlist-sync-health-dashboard.html",import.meta.url));
 assert(html.includes('id="recovery-preview"'));
 assert(html.includes('planPlaylistSyncRecovery'));
 assert(html.includes('id="recovery-plan"'));
 assert(html.includes("does not connect an executor"));
 assert(!/fetch\s*\(/.test(html));
 assert(!html.includes("supabase.from("));
});
