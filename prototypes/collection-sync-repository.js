const isRecord=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const clone=v=>structuredClone(v);
const canonical=v=>Array.isArray(v)?`[${v.map(canonical).join(",")}]`:isRecord(v)?`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`:JSON.stringify(v);
const snapshot=c=>({collectionId:c.id,revision:c.revision,name:c.name,showIds:[...c.showIds],deleted:c.deleted});
function valid(action,p){
 if(!isRecord(p)||["ownerId","userId","user_id"].some(k=>k in p))return false;
 const keys=Object.keys(p);
 if(action==="collection.create")return typeof p.name==="string"&&!!p.name.trim()&&p.name.length<=120&&(p.showIds===undefined||(Array.isArray(p.showIds)&&p.showIds.every(x=>typeof x==="string")));
 if(action==="collection.update")return keys.length===1&&typeof p.name==="string"&&!!p.name.trim()&&p.name.length<=120;
 if(action==="collection.delete")return keys.length===0;
 if(action==="item.add")return keys.every(k=>["showId","position"].includes(k))&&typeof p.showId==="string"&&!!p.showId&&(p.position===undefined||Number.isSafeInteger(p.position));
 if(action==="item.remove")return keys.length===1&&typeof p.showId==="string";
 if(action==="item.reorder")return keys.length===1&&Array.isArray(p.showIds)&&p.showIds.every(x=>typeof x==="string")&&new Set(p.showIds).size===p.showIds.length;
 return false;
}
/** @param {{initialCollections?: Array<{id:string,ownerId:string,revision?:number,name?:string,showIds?:string[],deleted?:boolean}>}} [options] */
export function createInMemoryCollectionSyncRepository({initialCollections=[]}={}){
 const collections=new Map(),ledger=new Map();let fail=false;
 for(const x of initialCollections){if(!x?.id||!x?.ownerId||collections.has(x.id))throw new TypeError("Invalid fixture");collections.set(x.id,{id:x.id,ownerId:x.ownerId,revision:x.revision??0,name:x.name??"Untitled",showIds:[...(x.showIds??[])],deleted:x.deleted===true});}
 return Object.freeze({
  async applyOperation({principalId,request:r}){
   if(typeof principalId!=="string"||!principalId||!r?.operationId||!valid(r.action,r.payload))return{status:"invalid"};
   const key=principalId+":"+r.operationId,fp=canonical(r),old=ledger.get(key);
   if(old)return old.fp===fp?clone(old.result):{status:"idempotency_mismatch"};
   let c=collections.get(r.collectionId);
   if(r.action==="collection.create"){
    if(c)return c.ownerId===principalId?{status:"conflict",current:snapshot(c)}:{status:"not_found"};
    if(r.expectedRevision!==0)return{status:"conflict",current:{collectionId:r.collectionId,revision:0,name:null,showIds:[],deleted:false}};
    const n={id:r.collectionId,ownerId:principalId,revision:1,name:r.payload.name.trim(),showIds:[...new Set(r.payload.showIds??[])],deleted:false};
    if(fail){fail=false;throw Error("Injected commit failure");} collections.set(n.id,n);
    const result={status:"acknowledged",revision:1};ledger.set(key,{fp,result});return clone(result);
   }
   if(!c||c.ownerId!==principalId)return{status:"not_found"};
   if(c.deleted)return{status:"deleted"};
   if(r.expectedRevision!==c.revision)return{status:"conflict",current:snapshot(c),reason:"revision_mismatch"};
   const n=clone(c),p=r.payload;
   if(r.action==="collection.update")n.name=p.name.trim();
   else if(r.action==="collection.delete")n.deleted=true;
   else if(r.action==="item.add"){const i=p.position??n.showIds.length;if(n.showIds.includes(p.showId)||i<0||i>n.showIds.length)return{status:"invalid"};n.showIds.splice(i,0,p.showId);}
   else if(r.action==="item.remove"){const i=n.showIds.indexOf(p.showId);if(i<0)return{status:"invalid"};n.showIds.splice(i,1);}
   else if(r.action==="item.reorder"){if(p.showIds.length!==n.showIds.length||p.showIds.some(x=>!n.showIds.includes(x)))return{status:"invalid"};n.showIds=[...p.showIds];}
   else return{status:"invalid"};
   n.revision++;
   if(fail){fail=false;throw Error("Injected commit failure");}
   collections.set(n.id,n);const result={status:"acknowledged",revision:n.revision};ledger.set(key,{fp,result});return clone(result);
  },
  failNextCommit(){fail=true;},
  inspectCollection(id){const c=collections.get(id);return c?{...snapshot(c),ownerId:c.ownerId}:null;},
  inspectOperationCount(){return ledger.size;}
 });
}
