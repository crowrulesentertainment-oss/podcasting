import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildPlaylistSyncSupportBundle, categorizePlaylistSyncError, getPlaylistRetryEligibility } from "../../prototypes/playlist-sync-diagnostics.js";
Deno.test("Phase 3.140 classifies retryable and non-retryable failure categories", () => {
  assertEquals(categorizePlaylistSyncError({status:503}).category,"network");
  assertEquals(categorizePlaylistSyncError({status:429}).category,"rate_limit");
  assertEquals(categorizePlaylistSyncError({status:401}).category,"authentication");
  assertEquals(categorizePlaylistSyncError({status:409}).category,"conflict");
  assertEquals(categorizePlaylistSyncError({status:422}).category,"validation");
  assertEquals(categorizePlaylistSyncError({status:403}).category,"permission");
  assertEquals(categorizePlaylistSyncError({message:"unexpected"}).category,"unknown");
});
Deno.test("retry eligibility is explicit and bounded", () => {
  assert(getPlaylistRetryEligibility({status:"failed",category:"network",attempts:2,online:true}).eligible);
  assert(getPlaylistRetryEligibility({status:"failed",category:"rate_limit",attempts:1,online:true}).eligible);
  assert(!getPlaylistRetryEligibility({status:"failed",category:"network",attempts:5,online:true}).eligible);
  assert(!getPlaylistRetryEligibility({status:"failed",category:"network",attempts:2,online:false}).eligible);
  assert(!getPlaylistRetryEligibility({status:"conflict",category:"conflict",attempts:0,online:true,conflictOpen:true}).eligible);
  assert(!getPlaylistRetryEligibility({status:"failed",category:"authentication",attempts:0,online:true}).eligible);
  assert(!getPlaylistRetryEligibility({status:"pending",category:"network",attempts:0,online:true}).eligible);
});
Deno.test("support bundle allowlists fields and redacts identifiers, payloads, and raw errors", () => {
  const bundle=buildPlaylistSyncSupportBundle({
    generatedAt:"2026-12-08T07:00:00.000Z",connectivity:"online",
    records:[{id:"real-op-id",ownerId:"private-owner",playlistId:"private-playlist",episodeId:"private-episode",action:"episode.add",status:"failed",attempts:2,errorCode:"ETIMEDOUT",errorMessage:"raw secret-like error",payload:{title:"private episode"},updated:"2026-12-08 07:00 PT"}],
    events:[{type:"send_failed",recordIndex:0,at:"2026-12-08T06:59:00Z",accountId:"private-account",raw:"secret"},{type:"unknown_private_event",recordIndex:0,at:"2026-12-08T07:00:00Z"}]
  });
  assertEquals(bundle.records[0].operationRef,"operation-1");
  assertEquals(bundle.records[0].errorCategory,"network");
  assertEquals(bundle.records[0].retryEligible,true);
  assertEquals(bundle.eventHistory.length,1);
  const serialized=JSON.stringify(bundle);
  for(const secret of ["real-op-id","private-owner","private-playlist","private-episode","private-account","raw secret-like error","private episode","secret"]) assert(!serialized.includes(secret));
  assertEquals(bundle.privacy.identifiersRedacted,true);
});
Deno.test("support bundle never emits raw messages, stacks, URLs, or arbitrary record keys", () => {
  const bundle=buildPlaylistSyncSupportBundle({records:[{action:"bad action",status:"failed",message:"raw",stack:"stack",url:"https://private.invalid",payload:{x:1},attempts:0}],events:[{type:"queued",at:"not-a-date",rawError:"bad"}]});
  const serialized=JSON.stringify(bundle);
  for(const key of ['"stack":','"url":','"payload":','"message":','"rawError":',"private.invalid"]) assert(!serialized.includes(key));
  assertStringIncludes(serialized,'"action":"unknown"');
  assertEquals(bundle.eventHistory[0].at,null);
});
