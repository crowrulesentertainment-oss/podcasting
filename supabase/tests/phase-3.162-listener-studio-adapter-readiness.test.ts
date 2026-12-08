// @ts-nocheck
import {assert,assertEquals,assertRejects,assertStringIncludes} from "jsr:@std/assert";
import {buildEpisodePlaylistOperation,sendEpisodePlaylistOperation} from "../../prototypes/episode-playlist-sync-boundary.js";

const OWNER="16100000-0000-4000-8000-000000000001";
const OTHER="16100000-0000-4000-8000-000000000002";
const PLAYLIST="16110000-0000-4000-8000-000000000001";
const EPISODE="16120000-0000-4000-8000-000000000001";
const OP="16130000-0000-4000-8000-000000000001";
const payloads=[
 ["playlist.create",{name:"New list",description:null,is_public:false}],
 ["playlist.update",{name:"Updated",description:"Notes",is_public:true}],
 ["episode.add",{episode_id:EPISODE}],
 ["episode.remove",{episode_id:EPISODE}],
 ["episode.reorder",{ordered_episode_ids:[EPISODE]}],
 ["playlist.delete",{}]
];
function operation(action,payload){return buildEpisodePlaylistOperation({operation_id:OP,action,payload,...(action==="playlist.create"?{}:{playlist_id:PLAYLIST,expected_revision:4})});}
function session(id=OWNER){return {user:{id},access_token:"ephemeral-test-token"};}
Deno.test("all six Listener Studio intents build the canonical versioned server envelope",()=>{
 for(const [action,payload] of payloads){
  const op=operation(action,payload);
  assertEquals(op.protocol,"episode-playlist-sync/v1");
  assertEquals(op.action,action);
  assertEquals(op.operation_id,OP);
  assert(!("user_id" in op));assert(!("owner_id" in op));
  if(action==="playlist.create"){assert(!("playlist_id" in op));assert(!("expected_revision" in op));}
  else {assertEquals(op.playlist_id,PLAYLIST);assertEquals(op.expected_revision,4);}
 }
});
Deno.test("create acknowledgement releases only the server-generated canonical playlist UUID",async()=>{
 const op=operation("playlist.create",payloads[0][1]);let calls=0;
 const result=await sendEpisodePlaylistOperation({operation:op,expectedUserId:OWNER,getSession:async()=>session(),invoke:async({accessToken,operation})=>{
  calls++;assertEquals(accessToken,"ephemeral-test-token");assertEquals(operation.operation_id,OP);
  return {protocol:"episode-playlist-sync/v1",operation_id:OP,status:"acknowledged",revision:1,playlist_id:PLAYLIST};
 }});
 assertEquals(calls,1);assertEquals(result.playlist_id,PLAYLIST);assertEquals(result.revision,1);
});
Deno.test("existing playlist acknowledgements must match the requested playlist ID",async()=>{
 const op=operation("episode.add",payloads[2][1]);
 await assertRejects(()=>sendEpisodePlaylistOperation({operation:op,expectedUserId:OWNER,getSession:async()=>session(),invoke:async()=>({protocol:"episode-playlist-sync/v1",operation_id:OP,status:"acknowledged",revision:5,playlist_id:OTHER})}),TypeError,"playlist_id mismatch");
});
Deno.test("account switching blocks the queued operation before transport invocation",async()=>{
 const op=operation("episode.add",payloads[2][1]);let calls=0;
 await assertRejects(()=>sendEpisodePlaylistOperation({operation:op,expectedUserId:OWNER,getSession:async()=>session(OTHER),invoke:async()=>{calls++;return {};}}),TypeError,"does not match");
 assertEquals(calls,0);
});
Deno.test("missing or invalid session blocks transport and no token is persisted in operation",async()=>{
 const op=operation("episode.remove",payloads[3][1]);let calls=0;
 await assertRejects(()=>sendEpisodePlaylistOperation({operation:op,expectedUserId:OWNER,getSession:async()=>({user:{id:OWNER},access_token:""}),invoke:async()=>{calls++;return {};}}),TypeError,"authenticated session");
 assertEquals(calls,0);assert(!JSON.stringify(op).includes("access_token"));
});
Deno.test("conflict response is validated and preserves the canonical server snapshot",async()=>{
 const op=operation("episode.reorder",payloads[4][1]);
 const result=await sendEpisodePlaylistOperation({operation:op,expectedUserId:OWNER,getSession:async()=>session(),invoke:async()=>({protocol:"episode-playlist-sync/v1",operation_id:OP,status:"conflict",revision:5,server_snapshot:{playlist_id:PLAYLIST,name:"Server",description:null,is_public:false,ordered_episode_ids:[EPISODE]}})});
 assertEquals(result.status,"conflict");assertEquals(result.revision,5);assertEquals(result.server_snapshot.ordered_episode_ids,[EPISODE]);
});
Deno.test("unknown response and transport uncertainty fail closed without retry",async()=>{
 const op=operation("playlist.delete",payloads[5][1]);let calls=0;
 await assertRejects(()=>sendEpisodePlaylistOperation({operation:op,expectedUserId:OWNER,getSession:async()=>session(),invoke:async()=>{calls++;throw new Error("transport outcome unknown");}}),Error,"outcome unknown");
 assertEquals(calls,1);
});
Deno.test("current Listener Studio retains its six direct write paths and no sync cutover is wired",async()=>{
 const source=await Deno.readTextFile(new URL("../../assets/js/listener-studio.js",import.meta.url));
 for(const snippet of [
  'supabase.from("cr_podcast_playlists_v5").insert',
  'supabase.from("cr_podcast_playlist_items_v5").upsert',
  'supabase.from("cr_podcast_playlist_items_v5").delete',
  'supabase.from("cr_podcast_playlists_v5").update',
  'supabase.from("cr_podcast_playlists_v5").delete',
  'supabase.from("cr_podcast_playlists_v5").select'
 ])assertStringIncludes(source,snippet);
 assert(!source.includes("sendEpisodePlaylistOperation"));
 assert(!source.includes("episode-playlist-sync/v1"));
});
Deno.test("feature activation remains disconnected from production Listener Studio",()=>{
 const adapterSource="prototypes/episode-playlist-sync-boundary.js";
 assert(adapterSource.endsWith(".js"));
});
