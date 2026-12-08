const TYPES=new Set(["recovery_previewed","retry_recommended","conflict_review_opened","conflict_reviewed","approval_recorded","approval_declined","record_discarded","report_exported"]);
const STATUSES=new Set(["proposed","blocked","reviewed","approved_demo_only","declined","discarded","exported"]);
function safeRef(value,prefix){return typeof value==="string"&&new RegExp("^"+prefix+"-[1-9][0-9]*$").test(value)?value:null;}
/** @param {{type?:string,status?:string,actionRef?:string|null,operationRef?:string|null,at?:string}} input */
export function createPlaylistRecoveryAuditEntry({type,status,actionRef=null,operationRef=null,at=new Date().toISOString()}={}){
 if(!TYPES.has(type)||!STATUSES.has(status)||typeof at!=="string"||!Number.isFinite(Date.parse(at)))return null;
 return {eventRef:null,type,status,actionRef:safeRef(actionRef,"recovery"),operationRef:safeRef(operationRef,"operation"),at:new Date(at).toISOString()};
}
/** @param {Array<Record<string, unknown>>} entries @param {{type?:string,status?:string,actionRef?:string|null,operationRef?:string|null,at?:string}} input @param {number} limit */
export function appendPlaylistRecoveryAudit(entries=[],input={},limit=200){
 const prior=Array.isArray(entries)?entries.filter(x=>x&&TYPES.has(x.type)&&STATUSES.has(x.status)&&typeof x.at==="string"&&Number.isFinite(Date.parse(x.at))).slice(-Math.max(1,limit-1)):[];
 const entry=createPlaylistRecoveryAuditEntry(input);if(!entry)return {entries:prior,entry:null};
 const lastSequence=prior.reduce((max,item)=>Math.max(max,Number(/^audit-([1-9][0-9]*)$/.exec(item.eventRef||"")?.[1]||0)),0);
 entry.eventRef="audit-"+(lastSequence+1);
 return {entries:[...prior,entry].slice(-limit),entry};
}
/** @param {Array<Record<string, unknown>>} entries @param {string} generatedAt */
export function buildPlaylistRecoveryAuditReport(entries=[],generatedAt=new Date().toISOString()){
 const safe=Array.isArray(entries)?entries.filter(x=>x&&TYPES.has(x.type)&&STATUSES.has(x.status)&&typeof x.at==="string"&&Number.isFinite(Date.parse(x.at))).slice(-200).map((x,i)=>({
  eventRef:"audit-"+(i+1),type:x.type,status:x.status,
  actionRef:safeRef(x.actionRef,"recovery"),operationRef:safeRef(x.operationRef,"operation"),
  at:new Date(x.at).toISOString()
 })):[];
 return {schemaVersion:1,environment:"synthetic-demo",generatedAt:Number.isFinite(Date.parse(generatedAt))?new Date(generatedAt).toISOString():null,eventCount:safe.length,events:safe};
}

/** @param {Array<Record<string, unknown>>} entries @param {{query?:string,type?:string,status?:string,from?:string,to?:string}} filters */
export function filterPlaylistRecoveryAudit(entries=[],{query="",type="all",status="all",from="",to=""}={}){
 const needle=String(query).trim().toLowerCase();
 const start=from&&Number.isFinite(Date.parse(from))?Date.parse(from):null;
 const end=to&&Number.isFinite(Date.parse(to))?Date.parse(to)+86400000-1:null;
 return (Array.isArray(entries)?entries:[]).filter(entry=>{
  if(!entry||!TYPES.has(entry.type)||!STATUSES.has(entry.status)||typeof entry.at!=="string"||!Number.isFinite(Date.parse(entry.at)))return false;
  const timestamp=Date.parse(entry.at);
  if(type!=="all"&&entry.type!==type)return false;
  if(status!=="all"&&entry.status!==status)return false;
  if(start!==null&&timestamp<start)return false;
  if(end!==null&&timestamp>end)return false;
  if(needle&&![(entry.eventRef||""),(entry.type||""),(entry.status||""),(entry.actionRef||""),(entry.operationRef||"")].some(value=>String(value).toLowerCase().includes(needle)))return false;
  return true;
 }).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
}
/** @param {Array<Record<string, unknown>>} entries */
export function summarizePlaylistRecoveryAudit(entries=[]){
 const valid=(Array.isArray(entries)?entries:[]).filter(x=>x&&TYPES.has(x.type)&&STATUSES.has(x.status)&&typeof x.at==="string"&&Number.isFinite(Date.parse(x.at)));
 const counts={};for(const entry of valid)counts[entry.type]=(counts[entry.type]||0)+1;
 return {eventCount:valid.length,approvalCount:valid.filter(x=>x.type==="approval_recorded").length,declinedCount:valid.filter(x=>x.type==="approval_declined").length,conflictReviewCount:valid.filter(x=>x.type==="conflict_review_opened"||x.type==="conflict_reviewed").length,exportCount:valid.filter(x=>x.type==="report_exported").length,latestAt:valid.reduce((latest,x)=>!latest||Date.parse(x.at)>Date.parse(latest)?x.at:latest,null),byType:counts};
}
