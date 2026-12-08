// Phase 3.112 recovery-center view/export model. Pure functions; no storage or network.
const SAFE_CODES = new Set(["account_mismatch","collection_deleted","revision_conflict","permission_denied","validation_failed","unknown_failure"]);
function assertSnapshot(snapshot, authenticatedUserId) {
  if (!authenticatedUserId || !snapshot || snapshot.ownerId !== authenticatedUserId || !Array.isArray(snapshot.queue) || !Array.isArray(snapshot.acknowledged) || !Array.isArray(snapshot.resolvedConflicts)) throw new Error("Recovery snapshot does not match the authenticated account or expected format");
  const ids = new Set();
  for (const item of snapshot.queue) {
    if (!item || item.ownerId !== authenticatedUserId || typeof item.id !== "string" || !item.id || typeof item.collectionId !== "string" || !item.collectionId || typeof item.type !== "string" || !item.type || !["pending","sending","conflicted","failed"].includes(item.state) || ids.has(item.id)) throw new Error("Recovery snapshot contains an invalid or cross-account operation");
    ids.add(item.id);
  }
}
function safeReason(item) {
  const raw = String(item?.lastError || item?.code || "").toLowerCase();
  for (const code of SAFE_CODES) if (raw.includes(code)) return code;
  if (item?.state === "conflicted") return "revision_conflict";
  if (item?.state === "failed") return "unknown_failure";
  return null;
}
function summarizeOperation(item) {
  const summary = { operationId:item.id, collectionId:item.collectionId, action:item.type, baseRevision:Number.isSafeInteger(item.baseRevision)?item.baseRevision:null, state:item.state==="sending"?"pending-after-restart":item.state, attempts:Number.isSafeInteger(item.attempts)?item.attempts:0, reasonCode:safeReason(item) };
  const payload = item.payload || {};
  if (typeof payload.showId === "string") summary.showId = payload.showId;
  if (Array.isArray(payload.showIds) && payload.showIds.every(id=>typeof id==="string")) summary.showIds = [...payload.showIds];
  if (Number.isSafeInteger(payload.position)) summary.position = payload.position;
  return summary;
}
/** @param {{authenticatedUserId:string,syncSnapshot:any,serverSnapshots?:any[]}} options */
export function buildRecoveryCenterModel({authenticatedUserId,syncSnapshot,serverSnapshots=[]}) {
  assertSnapshot(syncSnapshot,authenticatedUserId);
  if (!Array.isArray(serverSnapshots)) throw new Error("Server snapshot list must be an array");
  const operations=syncSnapshot.queue.map(summarizeOperation);
  const pending=operations.filter(x=>x.state==="pending"||x.state==="pending-after-restart");
  const conflicts=operations.filter(x=>x.state==="conflicted");
  const failed=operations.filter(x=>x.state==="failed");
  const comparisons=serverSnapshots.map(server=>{
    if (!server||server.ownerId!==authenticatedUserId||typeof server.collectionId!=="string"||!Number.isSafeInteger(server.revision)||!Array.isArray(server.showIds)) throw new Error("Server comparison snapshot is invalid or belongs to another account");
    const ops=operations.filter(x=>x.collectionId===server.collectionId);
    return {collectionId:server.collectionId,serverRevision:server.revision,localOperationCount:ops.length,conflictCount:ops.filter(x=>x.state==="conflicted").length,hasPendingChanges:ops.some(x=>x.state==="pending"||x.state==="pending-after-restart"),serverDeleted:server.deleted===true||server.deletedAt!=null};
  });
  return {status:"recovery-center",counts:{pending:pending.length,conflicts:conflicts.length,failed:failed.length,total:operations.length},collections:[...new Set(operations.map(x=>x.collectionId))],operations,comparisons,actions:{export:operations.length>0,reviewConflicts:conflicts.length>0,reviewFailures:failed.length>0,retryAutomatically:false,discardAutomatically:false},privacy:{payloadsRedacted:true,credentialsIncluded:false,rawErrorsIncluded:false}};
}
/** @param {{authenticatedUserId:string,syncSnapshot:any,exportedAt?:string|null}} options */
export function createRecoveryExport({authenticatedUserId,syncSnapshot,exportedAt=null}) {
  const model=buildRecoveryCenterModel({authenticatedUserId,syncSnapshot});
  return {format:"crowrules-listener-sync-recovery",version:1,exportedAt:typeof exportedAt==="string"?exportedAt:null,counts:model.counts,operations:model.operations,resolvedConflictCount:syncSnapshot.resolvedConflicts.length,acknowledgedCount:syncSnapshot.acknowledged.length,privacy:model.privacy};
}
export function confirmRecoveryDiscard({authenticatedUserId,syncSnapshot,confirmationText}) {
  assertSnapshot(syncSnapshot,authenticatedUserId);
  if (confirmationText!=="DISCARD MY LOCAL CHANGES") throw new Error("Explicit discard confirmation is required");
  return {status:"discard-confirmed",ownerId:authenticatedUserId,operationIds:syncSnapshot.queue.map(x=>x.id),requiresPersistentStoreRemoval:true,originalSnapshotPreservedUntilCallerRemovesIt:true};
}
