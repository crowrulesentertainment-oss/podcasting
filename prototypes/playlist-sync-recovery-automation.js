import { categorizePlaylistSyncError, getPlaylistRetryEligibility } from "./playlist-sync-diagnostics.js";
const SAFE_ACTIONS = new Set(["resume_pending","retry_failed","review_conflict","resolve_dependency"]);
const cleanRef = index => "operation-" + (index + 1);
/** Builds a read-only recovery proposal. It never invokes adapters or mutates queue state.
 * @param {{records?: Array<Record<string, unknown>>, online?: boolean, maxAttempts?: number, now?: string}} options
 */
export function planPlaylistSyncRecovery(options = {}) {
  const { records = [], online = true, maxAttempts = 5, now = new Date().toISOString() } = options;
  const actions = [];
  const blocked = [];
  records.forEach((record, index) => {
    const status = typeof record.status === "string" ? record.status : "unknown";
    const category = typeof record.errorCategory === "string" ? record.errorCategory :
      categorizePlaylistSyncError({code:record.errorCode,message:record.errorMessage,status:record.httpStatus}).category;
    const operationRef = cleanRef(index);
    if (record.dependsOnIndex !== undefined &&
        (!Number.isInteger(record.dependsOnIndex) || record.dependsOnIndex < 0 || record.dependsOnIndex >= records.length || record.dependsOnIndex === index)) {
      blocked.push({operationRef,reason:"invalid_dependency"});
      return;
    }
    if (record.dependsOnIndex !== undefined) {
      const dependency = records[record.dependsOnIndex];
      if (!["synced","acknowledged","complete"].includes(dependency.status)) {
        blocked.push({operationRef,reason:"dependency_not_acknowledged",dependencyRef:cleanRef(record.dependsOnIndex)});
        return;
      }
    }
    let kind = null;
    let reason = "";
    if (status === "pending") { kind = "resume_pending"; reason = "Pending operation can be resumed by an explicit Sync"; }
    else if (status === "failed") {
      const eligibility = getPlaylistRetryEligibility({status,category,attempts:record.attempts ?? 0,maxAttempts,online,conflictOpen:record.conflictOpen === true});
      if (eligibility.eligible) { kind = "retry_failed"; reason = "Transient failure is within retry limits"; }
      else { blocked.push({operationRef,reason:eligibility.reasons.join("; ")}); return; }
    } else if (status === "conflict" || record.conflictOpen === true) {
      kind = "review_conflict"; reason = "Conflict requires a fresh server snapshot and user decision";
    } else if (status === "held") {
      blocked.push({operationRef,reason:"held_until_dependency_or_conflict_resolves"}); return;
    } else return;
    if (!SAFE_ACTIONS.has(kind)) return;
    actions.push({
      actionRef:"recovery-" + (actions.length + 1),
      operationRef,
      kind,
      reason,
      requiresExplicitApproval:true,
      requiresFreshState:true,
      operationIdRequired:true,
      automaticExecution:false
    });
  });
  return {
    schemaVersion:1,
    planType:"playlist-sync-recovery-preview",
    generatedAt: typeof now === "string" && Number.isFinite(Date.parse(now)) ? new Date(now).toISOString() : null,
    environment:"synthetic-demo",
    onlineHint:online === true,
    actions,
    blocked,
    executionPolicy:{automaticExecution:false,approvalRequired:true,freshStateRequired:true,serverMustEnforceOwnerAndRevision:true}
  };
}
/** Executes one approved proposal through injected adapters only. No adapter means no execution.
 * @param {{plan?: {environment?: string, executionPolicy?: {automaticExecution?: boolean}, actions?: Array<{actionRef:string,operationRef:string,kind:string,reason:string,automaticExecution:boolean,requiresExplicitApproval:boolean}>}, actionRef?: string, confirm?: (input:{actionRef:string,operationRef:string,kind:string,reason:string})=>Promise<boolean>, revalidate?: (input:{operationRef:string,expectedKind:string})=>Promise<{current:boolean,ownerVerified:boolean,revisionVerified:boolean,operationId:string,expectedRevision?:number}|null>, execute?: (input:{actionRef:string,operationRef:string,kind:string,operationId:string,expectedRevision?:number})=>Promise<unknown>}} options
 */
export async function executeApprovedPlaylistRecovery(options = {}) {
  const {plan,actionRef,confirm,revalidate,execute} = options;
  if (!plan || plan.environment !== "synthetic-demo" || plan.executionPolicy?.automaticExecution !== false) return {status:"rejected",reason:"invalid_plan"};
  const action = Array.isArray(plan.actions) ? plan.actions.find(item => item.actionRef === actionRef) : null;
  if (!action || action.automaticExecution !== false || action.requiresExplicitApproval !== true) return {status:"rejected",reason:"action_not_eligible"};
  if (typeof confirm !== "function" || typeof revalidate !== "function" || typeof execute !== "function") return {status:"rejected",reason:"required_adapter_missing"};
  const approved = await confirm({actionRef:action.actionRef,operationRef:action.operationRef,kind:action.kind,reason:action.reason});
  if (approved !== true) return {status:"cancelled",reason:"user_declined"};
  const fresh = await revalidate({operationRef:action.operationRef,expectedKind:action.kind});
  if (!fresh || fresh.current !== true || fresh.ownerVerified !== true || fresh.revisionVerified !== true || typeof fresh.operationId !== "string" || !fresh.operationId.trim()) {
    return {status:"stale_or_unverified",reason:"fresh_owner_revision_and_operation_id_required"};
  }
  const result = await execute({actionRef:action.actionRef,operationRef:action.operationRef,kind:action.kind,operationId:fresh.operationId,expectedRevision:fresh.expectedRevision});
  return {status:"submitted",operationRef:action.operationRef,kind:action.kind,result};
}
