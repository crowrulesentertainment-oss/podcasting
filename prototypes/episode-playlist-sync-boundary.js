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
function exactKeys(value,allowed,label){
 if(!value||typeof value!=="object"||Array.isArray(value))fail(label+" must be an object");
 const keys=Object.keys(value);
 if(keys.some(key=>!allowed.includes(key)))fail(label+" contains unsupported fields");
}
function validatePayload(action,payload){
 exactKeys(payload,KEYS[action],"payload");
 if(action==="playlist.create"||action==="playlist.update"){
  if(typeof payload.name!=="string"||!payload.name.trim()||payload.name.trim().length>60)fail("name must be 1–60 characters");
  if(payload.description!==null&&payload.description!==undefined&&(typeof payload.description!=="string"||payload.description.length>500))fail("description must be null or at most 500 characters");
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
export function buildEpisodePlaylistOperation(input){
 if(!input||typeof input!=="object")fail("operation input is required");
 exactKeys(input,["operation_id","action","playlist_id","expected_revision","payload"],"operation");
 const {operation_id,action,playlist_id,expected_revision,payload}=input;
 if(typeof operation_id!=="string"||!UUID.test(operation_id))fail("operation_id must be a UUID");
 if(!ACTIONS.has(action))fail("unsupported action");
 const isCreate=action==="playlist.create";
 if(isCreate){
  if(playlist_id!==undefined&&playlist_id!==null)fail("create must not supply playlist_id");
  if(expected_revision!==undefined&&expected_revision!==null)fail("create must not supply expected_revision");
 }else{
  if(typeof playlist_id!=="string"||!UUID.test(playlist_id))fail("playlist_id must be a UUID");
  if(!Number.isSafeInteger(expected_revision)||expected_revision<1)fail("expected_revision must be a non-negative integer");
 }
 const envelope={protocol:"episode-playlist-sync/v1",operation_id,action,payload:validatePayload(action,payload)};
 if(!isCreate){envelope.playlist_id=playlist_id;envelope.expected_revision=expected_revision;}
 return Object.freeze(envelope);
}
/**
 * Send exactly one operation using the current authenticated session.
 * The user ID is checked locally but never sent as an authorization claim.
 * An uncertain transport result is propagated; this adapter never retries or
 * falls back to a second writer.
 */
export async function sendEpisodePlaylistOperation({operation,getSession,invoke}){
 if(typeof getSession!=="function"||typeof invoke!=="function")fail("getSession and invoke are required");
 const session=await getSession();
 if(!session?.user?.id||typeof session.access_token!=="string"||!session.access_token)fail("an authenticated session is required");
 const response=await invoke({accessToken:session.access_token,operation});
 if(!response||response.operation_id!==operation.operation_id)fail("acknowledgement operation_id mismatch");
 if(response.status==="acknowledged"){
  if(!Number.isSafeInteger(response.revision)||response.revision<0)fail("acknowledgement revision is invalid");
  if(operation.action==="playlist.create"&&(typeof response.playlist_id!=="string"||!UUID.test(response.playlist_id)))fail("create acknowledgement must return a canonical playlist UUID");
  return Object.freeze({status:"acknowledged",operation_id:response.operation_id,revision:response.revision,...(response.playlist_id?{playlist_id:response.playlist_id}:{})});
 }
 if(response.status==="conflict"){
  if(!Number.isSafeInteger(response.revision)||response.revision<0||!response.server_snapshot||typeof response.server_snapshot!=="object")fail("conflict response is incomplete");
  return Object.freeze({status:"conflict",operation_id:response.operation_id,revision:response.revision,server_snapshot:response.server_snapshot});
 }
 fail("unknown or malformed operation response");
}
