function clone(value){return structuredClone(value);}
function initialState(){return {records:[],nextSequence:1};}
function validateState(state){
 if(!state||typeof state!=="object"||!Array.isArray(state.records)||!Number.isSafeInteger(state.nextSequence)||state.nextSequence<1)throw new Error("IndexedDB queue state is corrupt or incompatible");
}
function requestError(request){return request.error||new Error("IndexedDB request failed");}

/**
 * Durable store for the Phase 3.175 queue.
 * IndexedDB readwrite transactions serialize competing tabs over this database.
 * The transaction callback MUST be synchronous: awaiting inside it can allow
 * the browser to auto-close the transaction before its writes are committed.
 */
/** @param {{indexedDB?: any,databaseName?: string,storeName?: string}} options */
export function createIndexedDBQueueStore(options={}){
 const {indexedDB:factory,databaseName="crowrules-podcast-queue-v1",storeName="queue_state"}=options;
 if(!factory||typeof factory.open!=="function")throw new TypeError("an IndexedDB factory is required");
 if(typeof databaseName!=="string"||!databaseName.trim()||typeof storeName!=="string"||!storeName.trim())throw new TypeError("valid database and store names are required");
 let opening;
 function open(){
  if(opening)return opening;
  opening=new Promise((resolve,reject)=>{
   let request;
   try{request=factory.open(databaseName,1);}catch(error){reject(error);return;}
   request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(storeName))db.createObjectStore(storeName);};
   request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
   request.onerror=()=>reject(requestError(request));
   request.onblocked=()=>reject(new Error("IndexedDB open blocked by another connection"));
  });
  opening.catch(()=>{opening=undefined;});
  return opening;
 }
 return Object.freeze({
  async transact(callback){
   if(typeof callback!=="function")throw new TypeError("transaction callback required");
   const db=await open();
   return await new Promise((resolve,reject)=>{
    let tx,request,result,callbackError;
    try{tx=db.transaction(storeName,"readwrite");request=tx.objectStore(storeName).get("state");}
    catch(error){reject(error);return;}
    request.onsuccess=()=>{
     try{
      const state=request.result===undefined?initialState():request.result;
      validateState(state);
      const draft=clone(state);
      result=callback(draft);
      if(result&&typeof result.then==="function")throw new TypeError("IndexedDB transaction callback must be synchronous");
      const persisted=clone(draft);
      tx.objectStore(storeName).put(persisted,"state");
      result=clone(result);
     }catch(error){callbackError=error;try{tx.abort();}catch{}}
    };
    request.onerror=()=>{callbackError=requestError(request);try{tx.abort();}catch{}};
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(callbackError||tx.error||new Error("IndexedDB transaction failed"));
    tx.onabort=()=>reject(callbackError||tx.error||new Error("IndexedDB transaction aborted"));
   });
  },
  async close(){if(opening){try{(await opening).close();}catch{}}opening=undefined;}
 });
}
