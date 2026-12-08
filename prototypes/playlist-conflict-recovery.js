/**
 * Phase 3.137 — account-scoped local persistence for unresolved playlist conflicts.
 * Browser-only recovery data. No Supabase calls, credentials, or production writes.
 */
const STORE = "playlistConflicts";
const VERSION = 1;
const clone = value => {
  if (typeof structuredClone !== "function") throw new Error("Safe structured cloning is unavailable");
  return structuredClone(value);
};
function requestResult(request) {
  return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result??null);request.onerror=()=>reject(request.error||new Error("IndexedDB request failed"));});
}
function transactionDone(tx) {
  return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error("IndexedDB transaction failed"));tx.onabort=()=>reject(tx.error||new Error("IndexedDB transaction aborted"));});
}
const recordKey=(ownerId,playlistId)=>JSON.stringify([ownerId,playlistId]);
function validateRecord(record,ownerId) {
  if (!record || record.schemaVersion!==1 || record.ownerId!==ownerId ||
      typeof record.playlistId!=="string" || !record.playlistId ||
      typeof record.conflictId!=="string" || !record.conflictId ||
      !record.localSnapshot || record.localSnapshot.ownerId!==ownerId ||
      record.localSnapshot.playlistId!==record.playlistId ||
      !Number.isInteger(record.localSnapshot.revision) ||
      !record.reviewedServerSnapshot || record.reviewedServerSnapshot.ownerId!==ownerId ||
      record.reviewedServerSnapshot.playlistId!==record.playlistId ||
      !Number.isInteger(record.reviewedServerSnapshot.revision) ||
      !["unresolved","reviewed"].includes(record.status)) {
    throw new Error("Invalid or cross-account playlist conflict recovery record");
  }
  return record;
}
export function createIndexedDbPlaylistConflictStore({indexedDB=globalThis.indexedDB,databaseName="crowrules-playlist-conflict-recovery"}={}) {
  if(!indexedDB||typeof indexedDB.open!=="function")throw new Error("IndexedDB is unavailable");
  let dbPromise;
  function database(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const request=indexedDB.open(databaseName,VERSION);
      request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:"recordKey"});};
      request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();dbPromise=undefined;};resolve(db);};
      request.onerror=()=>{dbPromise=undefined;reject(request.error||new Error("Could not open conflict recovery database"));};
      request.onblocked=()=>{dbPromise=undefined;reject(new Error("Conflict recovery database upgrade is blocked by another tab"));};
    });
    return dbPromise;
  }
  return Object.freeze({
    async load(ownerId,playlistId){
      if(!ownerId||!playlistId)throw new Error("Account and playlist IDs are required");
      const db=await database(),tx=db.transaction(STORE,"readonly"),done=transactionDone(tx);
      const value=await requestResult(tx.objectStore(STORE).get(recordKey(ownerId,playlistId)));await done;
      return value?clone(value):null;
    },
    async list(ownerId){
      if(!ownerId)throw new Error("An account ID is required");
      const db=await database(),tx=db.transaction(STORE,"readonly"),done=transactionDone(tx);
      const values=await requestResult(tx.objectStore(STORE).getAll());await done;
      return values.filter(x=>x.ownerId===ownerId).map(clone);
    },
    async save(ownerId,record){
      if(!ownerId||record?.ownerId!==ownerId)throw new Error("Cannot persist another account's conflict");
      validateRecord(record,ownerId);
      const db=await database(),tx=db.transaction(STORE,"readwrite"),done=transactionDone(tx);
      tx.objectStore(STORE).put({recordKey:recordKey(ownerId,record.playlistId),...clone(record)});await done;
    },
    async remove(ownerId,playlistId){
      if(!ownerId||!playlistId)throw new Error("Account and playlist IDs are required");
      const db=await database(),tx=db.transaction(STORE,"readwrite"),done=transactionDone(tx);
      tx.objectStore(STORE).delete(recordKey(ownerId,playlistId));await done;
    },
    async close(){if(dbPromise){const db=await dbPromise;db.close();dbPromise=undefined;}}
  });
}
/** @param {{ownerId:string,store:{load:Function,list:Function,save:Function,remove:Function,close?:Function},locks?:any}} options */
export function createPlaylistConflictRecovery({ownerId,store,locks=globalThis.navigator?.locks}={}) {
  if(!ownerId)throw new TypeError("An authenticated owner ID is required");
  if(!store||!["load","list","save","remove"].every(k=>typeof store[k]==="function"))throw new TypeError("A conflict recovery store is required");
  if(!locks||typeof locks.request!=="function")throw new Error("Web Locks are unavailable; conflict recovery fails closed");
  async function exclusive(authenticatedOwnerId,action){
    if(authenticatedOwnerId!==ownerId)throw new Error("Playlist conflict recovery account mismatch");
    return locks.request("crowrules-playlist-conflicts:"+ownerId,{mode:"exclusive",ifAvailable:true},async lock=>{
      if(!lock)return {state:"locked-by-another-tab"};
      return action();
    });
  }
  return Object.freeze({
    save:(authenticatedOwnerId,record)=>exclusive(authenticatedOwnerId,async()=>{
      validateRecord(record,ownerId);
      const prior=await store.load(ownerId,record.playlistId);
      if(prior){validateRecord(prior,ownerId);if(prior.conflictId!==record.conflictId)throw new Error("An existing conflict must be explicitly removed before replacement");}
      const saved={...clone(record),schemaVersion:1,createdAt:prior?.createdAt||record.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
      await store.save(ownerId,saved);return {state:"saved",record:clone(saved)};
    }),
    load:(authenticatedOwnerId,playlistId)=>exclusive(authenticatedOwnerId,async()=>{
      const record=await store.load(ownerId,playlistId);
      if(!record)return {state:"not-found"};
      try{validateRecord(record,ownerId);return {state:"restored",record:clone(record)};}
      catch(error){return {state:"invalid-record",error:String(error)};}
    }),
    list:authenticatedOwnerId=>exclusive(authenticatedOwnerId,async()=>{
      const records=await store.list(ownerId),valid=[],invalid=[];
      for(const record of records){try{validateRecord(record,ownerId);valid.push(clone(record));}catch{invalid.push({playlistId:record?.playlistId||null,state:"invalid-record"});}}
      return {state:"listed",records:valid,invalid};
    }),
    remove:(authenticatedOwnerId,playlistId)=>exclusive(authenticatedOwnerId,async()=>{
      await store.remove(ownerId,playlistId);return {state:"removed"};
    }),
    close:()=>typeof store.close==="function"?store.close():Promise.resolve()
  });
}
