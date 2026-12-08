import {buildPlaylistQueueDashboard} from "./playlist-queue-diagnostics.js";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function require(condition,message){if(!condition)throw new TypeError(message);}

/**
 * Read-only boundary for a future authenticated queue source.
 * The adapter is explicitly injected; this module creates no client, fetch,
 * transport, database query, or mutation capability.
 */
export function createPlaylistQueueReadAdapter({source,lifecycle}={}){
 require(source&&typeof source.readQueueRecords==="function","readQueueRecords source required");
 require(Object.keys(source).every(key=>key==="readQueueRecords"),"source must expose only readQueueRecords");
 require(lifecycle&&typeof lifecycle.getAccountState==="function","trusted account lifecycle required");

 return Object.freeze({
  async dashboard(){
   const account=lifecycle.getAccountState();
   if(account?.state!=="bound"||!UUID.test(account.userId||"")){
    return buildPlaylistQueueDashboard([],{accountState:"locked",featureEnabled:false});
   }
   const records=await source.readQueueRecords({accountId:account.userId});
   require(Array.isArray(records),"read source must return a record array");
   for(const record of records){
    require(record?.owner_id===account.userId,"read source returned a record for a different account");
   }
   // Deliberately keep the feature gate OFF. This is an interface contract,
   // not a synchronization or recovery activation mechanism.
   return buildPlaylistQueueDashboard(records,{accountState:"ready",featureEnabled:false});
  }
 });
}
