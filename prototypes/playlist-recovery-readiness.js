const CORE=["indexedDB","webLocks","secureRandom"];
/** @param {{indexedDB?:boolean,webLocks?:boolean,secureRandom?:boolean,secureContext?:boolean,localStorage?:boolean,storageEstimate?:boolean,online?:boolean,quotaBytes?:number,usageBytes?:number}} capabilities */
export function assessPlaylistRecoveryReadiness(capabilities={}){
 const checks=[
  {id:"indexedDB",label:"IndexedDB",state:capabilities.indexedDB===true?"ready":"blocked",detail:capabilities.indexedDB===true?"Browser exposes IndexedDB.":"IndexedDB is unavailable; local recovery records cannot be stored."},
  {id:"webLocks",label:"Web Locks",state:capabilities.webLocks===true?"ready":"blocked",detail:capabilities.webLocks===true?"Cross-tab lock API is available.":"Web Locks is unavailable; safe multi-tab coordination cannot be guaranteed."},
  {id:"secureRandom",label:"Secure random IDs",state:capabilities.secureRandom===true?"ready":"blocked",detail:capabilities.secureRandom===true?"Secure UUID generation is available.":"crypto.randomUUID is unavailable; stable operation references cannot be generated safely."},
  {id:"secureContext",label:"Secure browser context",state:capabilities.secureContext===true?"ready":"warning",detail:capabilities.secureContext===true?"The page is running in a secure context.":"Use HTTPS or localhost for browser storage and coordination APIs."},
  {id:"localStorage",label:"Local audit storage",state:capabilities.localStorage===true?"ready":"warning",detail:capabilities.localStorage===true?"Browser-local audit storage is available.":"Local storage is unavailable; audit and approval history may not persist."},
  {id:"storageEstimate",label:"Storage estimate",state:capabilities.storageEstimate===true?"ready":"warning",detail:capabilities.storageEstimate===true?"Browser provided a storage estimate.":"Storage quota is unknown; available capacity cannot be assessed."},
  {id:"online",label:"Connectivity",state:capabilities.online===true?"ready":"warning",detail:capabilities.online===true?"Browser reports an online connection.":"Browser reports offline; this is advisory and does not trigger sync."}
 ];
 const blocked=checks.filter(x=>x.state==="blocked").length;
 const warnings=checks.filter(x=>x.state==="warning").length;
 const state=blocked?"blocked":warnings?"warning":"ready";
 const quotaBytes=Number.isFinite(capabilities.quotaBytes)&&capabilities.quotaBytes>=0?capabilities.quotaBytes:null;
 const usageBytes=Number.isFinite(capabilities.usageBytes)&&capabilities.usageBytes>=0?capabilities.usageBytes:null;
 const usagePercent=quotaBytes>0&&usageBytes!==null?Math.min(100,Math.round(usageBytes/quotaBytes*100)):null;
 const recommendations=checks.filter(x=>x.state!=="ready").map(x=>x.detail);
 return {state,ready:state==="ready",blockedCount:blocked,warningCount:warnings,checks,storage:{quotaBytes,usageBytes,usagePercent},recommendations,productionReady:false};
}
