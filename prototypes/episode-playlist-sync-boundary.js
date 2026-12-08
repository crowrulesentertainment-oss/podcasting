const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIONS=new Set(["playlist.create","playlist.update","episode.add","episode.remove","episode.reorder","playlist.delete"]);
const KEYS={
 "playlist.create":["name","description","is_public"],
 "playlist.update":["name","description","is_public"],
 "episode.add":["episode_id"],
 "episode.remove":["episode_id"],
 "episode.reorder":["ordered_episode_ids"],
 "playlist.delete":[]
};
function fail(message){throw new TypeError(message);}
function exactKeys(value,allowed,label,required=allowed){
 if(!value||typeof value!=="object"||Array.isArray(value))fail(label+" must be an object");
 const keys=Object.keys(value);
 if(keys.some(key=>!allowed.includes(key)))fail(label+" contains unsupported fields");
 if(required.some(key=>!Object.prototype.hasOwnProperty.call(value,key)))fail(label+" is missing required fields");
}
function validatePayload(action,payload){
 exactKeys(payload,KEYS[action],"payload");
 if(action==="playlist.create"||action==="playlist.update"){
  if(typeof payload.name!=="string"||!payload.name.trim()||payload.name.trim().length>60)fail("name must be 1–60 characters");
  if(payload.description!==null&&(typeof payload.description!=="string"||payload.description.length>500))fail("description must be null or at most 500 characters");
  if(typeof payload.is_public!=="boolean")fail("is_public must be boolean");
 }
 if(action==="episode.add"||action==="episode.remove"){
  if(typeof payload.episode_id!=="string"||!UUID.test(payload.episode_id))fail("episode_id must be a UUID");
 }
 if(action==="episode.reorder"){
  if(!Array.isArray(payload.ordered_episode_ids)||payload.ordered_episode_ids.length>500)fail("ordered_episode_ids must be an array of at most 500 UUIDs");
  if(payload.ordered_episode_ids.some(id=>typeof id!=="string"||!UUID.test(id)))fail("ordered_episode_ids contains an invalid UUID");
  if(new Set(payload.ordered_episode_ids).size!==payload.ordered_episode_ids.length)fail("ordered_episode_ids must not contain duplicates");
 }
 return Object.fromEntries(Object.entries(payload).filter(([,value])=>value!==undefined));
}
/** Build the versioned, owner-agnostic episode-playlist operation envelope. */
/** @returns {Readonly<Record<string, any>>} */
export function buildEpisodePlaylistOperation(input){
 if(!input||typeof input!=="object")fail("operation input is required");
 exactKeys(input,["operation_id","action","playlist_id","expected_revision","payload"],"operation",["operation_id","action","payload"]);
 const {operation_id,action,playlist_id,expected_revision,payload}=input;
 if(typeof operation_id!=="string"||!UUID.test(operation_id))fail("operation_id must be a UUID");
 if(!ACTIONS.has(action))fail("unsupported action");
 const isCreate=action==="playlist.create";
 if(isCreate){
  if(playlist_id!==undefined&&playlist_id!==null)fail("create must not supply playlist_id");
  if(expected_revision!==undefined&&expected_revision!==null)fail("create must not supply expected_revision");
 }else{
  if(typeof playlist_id!=="string"||!UUID.test(playlist_id))fail("playlist_id must be a UUID");
  if(!Number.isSafeInteger(expected_revision)||expected_revision<1)fail("expected_revision must be a positive integer");
 }
 const envelope={protocol:"episode-playlist-sync/v1",operation_id,action,...validatePayload(action,payload)};
 if(!isCreate){envelope.playlist_id=playlist_id;envelope.expected_revision=expected_revision;}
 return Object.freeze(envelope);
}
/**
 * Send exactly one operation using the current authenticated session.
 * The user ID is checked locally but never sent as an authorization claim.
 * An uncertain transport result is propagated; this adapter never retries or
 * falls back to a second writer.
 */
/** @returns {Promise<Record<string, any>>} */
export async function sendEpisodePlaylistOperation({operation,expectedUserId,getSession,invoke}){
 if(typeof getSession!=="function"||typeof invoke!=="function")fail("getSession and invoke are required");
 if(typeof expectedUserId!=="string"||!UUID.test(expectedUserId))fail("expectedUserId must be the queued operation owner UUID");
 if(operation?.protocol!=="episode-playlist-sync/v1"||!UUID.test(operation.operation_id||""))fail("a canonical episode-playlist-sync/v1 operation is required");
 const session=await getSession();
 if(!session?.user?.id||typeof session.access_token!=="string"||!session.access_token)fail("an authenticated session is required");
 if(session.user.id!==expectedUserId)fail("authenticated account does not match the queued operation owner");
 const response=await invoke({accessToken:session.access_token,operation});
 if(!response||response.protocol!=="episode-playlist-sync/v1"||response.operation_id!==operation.operation_id)fail("response protocol or operation_id mismatch");
 if(response.status==="acknowledged"){
  exactKeys(response,["protocol","operation_id","status","revision","playlist_id"],"acknowledgement");
  if(!Number.isSafeInteger(response.revision)||response.revision<1)fail("acknowledgement revision must be a positive integer");
  if(typeof response.playlist_id!=="string"||!UUID.test(response.playlist_id))fail("acknowledgement must return a canonical playlist UUID");
  if(operation.action!=="playlist.create"&&response.playlist_id!==operation.playlist_id)fail("acknowledgement playlist_id mismatch");
  return Object.freeze({status:"acknowledged",operation_id:response.operation_id,revision:response.revision,playlist_id:response.playlist_id});
 }
 if(response.status==="conflict"){
  exactKeys(response,["protocol","operation_id","status","revision","server_snapshot"],"conflict");
  const snapshot=response.server_snapshot;
  if(!Number.isSafeInteger(response.revision)||response.revision<1||!snapshot||typeof snapshot!=="object"||Array.isArray(snapshot))fail("conflict response is incomplete");
  exactKeys(snapshot,["playlist_id","name","description","is_public","ordered_episode_ids"],"server_snapshot");
  if(snapshot.playlist_id!==operation.playlist_id||typeof snapshot.name!=="string"||!snapshot.name.trim()||snapshot.name.trim().length>60)fail("conflict snapshot identity or name is invalid");
  if(snapshot.description!==null&&(typeof snapshot.description!=="string"||snapshot.description.length>500))fail("conflict snapshot description is invalid");
  if(typeof snapshot.is_public!=="boolean"||!Array.isArray(snapshot.ordered_episode_ids)||snapshot.ordered_episode_ids.length>500
    ||snapshot.ordered_episode_ids.some(id=>typeof id!=="string"||!UUID.test(id))
    ||new Set(snapshot.ordered_episode_ids).size!==snapshot.ordered_episode_ids.length)fail("conflict snapshot membership is invalid");
  return Object.freeze({status:"conflict",operation_id:response.operation_id,revision:response.revision,server_snapshot:Object.freeze({...snapshot,ordered_episode_ids:Object.freeze([...snapshot.ordered_episode_ids])})});
 }
 fail("unknown or malformed operation response");
}
