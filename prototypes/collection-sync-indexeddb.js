import { createSyncClient } from "./collection-sync-client.js";
const STORE_NAME="accountQueues", META_STORE_NAME="metadata", STORE_VERSION=2;
function requestResult(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error||new Error("IndexedDB request failed"));});}
function transactionDone(tx){return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed"));tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted"));});}
function clone(value){if(typeof structuredClone!=="function")throw new Error("Safe sync snapshot cloning is unavailable");return structuredClone(value);}
export function createIndexedDbSyncStore({indexedDB=globalThis.indexedDB,databaseName="crowrules-listener-sync"}={}){
 if(!indexedDB||typeof indexedDB.open!=="function")throw new Error("IndexedDB is unavailable in this browser");
 let databasePromise;
 function database(){if(!databasePromise)databasePromise=new Promise((resolve,reject)=>{const req=indexedDB.open(databaseName,STORE_VERSION);let settled=false;
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE_NAME))db.createObjectStore(STORE_NAME,{keyPath:"ownerId"});if(!db.objectStoreNames.contains(META_STORE_NAME))db.createObjectStore(META_STORE_NAME,{keyPath:"key"});req.transaction.objectStore(META_STORE_NAME).put({key:"schema",version:STORE_VERSION});};
  req.onsuccess=()=>{const db=req.result;if(settled){db.close();return;}db.onversionchange=()=>{db.close();databasePromise=undefined;};settled=true;resolve(db);};
  req.onerror=()=>{if(settled)return;settled=true;databasePromise=undefined;reject(req.error||new Error("Could not open local sync database"));};
  req.onblocked=()=>{if(settled)return;settled=true;databasePromise=undefined;reject(new Error("Database upgrade blocked; close older Listener Studio tabs and retry"));};
 });return databasePromise;}
 return Object.freeze({
  async load(ownerId){if(!ownerId)throw new Error("An account ID is required");const db=await database(),tx=db.transaction(STORE_NAME,"readonly"),done=transactionDone(tx),record=await requestResult(tx.objectStore(STORE_NAME).get(ownerId));await done;return record?.snapshot??null;},
  async save(ownerId,snapshot){if(!ownerId||snapshot?.ownerId!==ownerId)throw new Error("Cannot persist another account's sync queue");const db=await database(),tx=db.transaction(STORE_NAME,"readwrite"),done=transactionDone(tx);tx.objectStore(STORE_NAME).put({ownerId,snapshot:clone(snapshot),updatedAt:new Date().toISOString()});await done;},
  async remove(ownerId){if(!ownerId)throw new Error("An account ID is required");const db=await database(),tx=db.transaction(STORE_NAME,"readwrite"),done=transactionDone(tx);tx.objectStore(STORE_NAME).delete(ownerId);await done;},
  async close(){if(databasePromise){const db=await databasePromise;db.close();databasePromise=undefined;}}
 });
}
/** @param {{ownerId:string,adapter:{applyOperation:(operation:any,authenticatedUserId:string)=>Promise<any>},store:{load:(ownerId:string)=>Promise<any>,save:(ownerId:string,snapshot:any)=>Promise<void>},locks?:({request:(name:string,options:{ifAvailable:boolean},callback:(lock:any)=>Promise<any>)=>Promise<any>}|null,retryPolicy?:{baseDelayMs:number,maxDelayMs:number,maxAttempts:number},canSend?:()=>boolean}} options */
export function createPersistentSyncClient(options){
 const {ownerId,adapter,store,retryPolicy,canSend}=options,locks=Object.hasOwn(options,"locks")?options.locks:globalThis.navigator?.locks;
 if(!store||typeof store.load!=="function"||typeof store.save!=="function")throw new TypeError("A per-account sync store is required");
 const client=createSyncClient({ownerId,adapter,...(retryPolicy?{retryPolicy}:{}),...(canSend?{canSend}:{})});
 async function persist(){const snapshot=client.inspect();await store.save(ownerId,snapshot);return snapshot;}
 let recoverySnapshot=null;
 async function restore(authenticatedUserId){
  if(!authenticatedUserId)return{status:"authentication-required",snapshot:client.inspect()};
  if(authenticatedUserId!==ownerId)return{status:"account-mismatch",snapshot:client.inspect()};
  const snapshot=await store.load(ownerId);
  if(!snapshot)return{status:"empty",snapshot:client.inspect()};
  try{const restored=client.restore(snapshot);recoverySnapshot=null;await persist();return{status:"restored",snapshot:restored};}
  catch(error){recoverySnapshot=clone(snapshot);return{status:"recovery-required",reason:String(error?.message||error),snapshot:clone(snapshot)};}
 }
 async function exportRecoverySnapshot(){if(recoverySnapshot===null)return null;return clone(recoverySnapshot);}
 async function discardRecoverySnapshot(){if(recoverySnapshot===null)return{status:"no-recovery-snapshot"};await store.remove(ownerId);const previous=clone(recoverySnapshot);recoverySnapshot=null;return{status:"discarded",ownerId,previous};}
 return Object.freeze({client,persist,restore,exportRecoverySnapshot,discardRecoverySnapshot,
  async enqueue(operation){const added=client.enqueue(operation);if(added)await persist();return added;},
  async flush(authenticatedUserId){if(!authenticatedUserId||authenticatedUserId!==ownerId)return{state:"account-mismatch",processed:0,pending:client.inspect().queue.length};if(!locks||typeof locks.request!=="function")return{state:"lock-unavailable",processed:0,pending:client.inspect().queue.length};
   return locks.request("crowrules-listener-sync:"+ownerId,{ifAvailable:true},async lock=>{if(!lock)return{state:"locked-by-another-tab",processed:0,pending:client.inspect().queue.length};await persist();const result=await client.flush(authenticatedUserId);await persist();return result;});},
  async resume(authenticatedUserId){if(authenticatedUserId!==ownerId)throw new Error("Cannot resume sync for a different authenticated account");client.resume(authenticatedUserId);await persist();},
  async signOut(){const result=client.pause();await persist();return{...result,ownerId,storageRetained:true};},
  async switchAccount(nextOwnerId){const result=client.switchAccount(nextOwnerId);await persist();return result;}
 });
}
