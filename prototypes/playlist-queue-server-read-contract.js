const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=new Set(["queued","claimed","uncertain","acknowledged","conflict","blocked","discarded"]);
const ACTIONS=new Set(["playlist.create","playlist.update","episode.add","episode.remove","episode.reorder","playlist.delete"]);
const PROTOCOL="playlist-queue-dashboard/v1";
const ALLOWED_QUERY=new Set(["limit","cursor"]);
function fail(message){throw Object.assign(new Error(message),{status:400});}
function iso(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))fail("invalid queue timestamp");return date.toISOString();}
function safeRecord(row){
 const operation=row?.operation;
 if(!UUID.test(operation?.operation_id||""))fail("invalid operation identity");
 if(!ACTIONS.has(operation?.action))fail("invalid operation action");
 if(!STATES.has(row.status))fail("invalid operation status");
 if(operation.playlist_id!==null&&operation.playlist_id!==undefined&&!UUID.test(operation.playlist_id))fail("invalid playlist identity");
 if(!Number.isSafeInteger(row.attempts)||row.attempts<0)fail("invalid attempt count");
 return Object.freeze({
  operation_id:operation.operation_id,
  action:operation.action,
  playlist_id:operation.playlist_id||null,
  status:row.status,
  attempts:row.attempts,
  created_at:iso(row.created_at),
  updated_at:iso(row.updated_at),
  lease_expires_at:row.lease?.expires_at==null?null:iso(row.lease.expires_at)
 });
}

/**
 * Framework-neutral server handler contract.
 * verifyBearerToken MUST cryptographically verify signature, issuer, audience,
 * expiry and revocation policy. readOwnedQueue MUST use the verified bearer
 * principal for its user-scoped database request so RLS/auth.uid() applies.
 * No service-role or caller-supplied owner filter is accepted here.
 */
export function createPlaylistQueueServerReadHandler({verifyBearerToken,readOwnedQueue}={}){
 if(typeof verifyBearerToken!=="function")throw new TypeError("trusted token verifier required");
 if(typeof readOwnedQueue!=="function")throw new TypeError("user-scoped read function required");
 return Object.freeze({
  async handle({authorization,query={}}={}){
   for(const key of Object.keys(query))if(!ALLOWED_QUERY.has(key))fail("unsupported query parameter");
   const match=typeof authorization==="string"?/^Bearer ([A-Za-z0-9._~-]+)$/.exec(authorization):null;
   if(!match)throw Object.assign(new Error("unauthenticated"),{status:401});
   let claims;
   try{claims=await verifyBearerToken(match[1]);}catch{throw Object.assign(new Error("unauthenticated"),{status:401});}
   if(claims?.role!=="authenticated"||!UUID.test(claims?.sub||""))throw Object.assign(new Error("unauthenticated"),{status:401});
   const limit=query.limit===undefined?25:Number(query.limit);
   if(!Number.isInteger(limit)||limit<1||limit>50)fail("invalid page size");
   const cursor=query.cursor===undefined?null:query.cursor;
   if(cursor!==null&&(typeof cursor!=="string"||cursor.length<1||cursor.length>256))fail("invalid cursor");
   const result=await readOwnedQueue({accessToken:match[1],limit,cursor});
   if(!result||!Array.isArray(result.records))throw new Error("invalid read result");
   if(result.records.length>limit)throw new Error("read exceeded requested page size");
   const records=result.records.map(safeRecord);
   const nextCursor=result.nextCursor??null;
   if(nextCursor!==null&&(typeof nextCursor!=="string"||nextCursor.length<1||nextCursor.length>256))throw new Error("invalid next cursor");
   return Object.freeze({status:200,body:Object.freeze({protocol:PROTOCOL,records:Object.freeze(records),next_cursor:nextCursor})});
  }
 });
}
