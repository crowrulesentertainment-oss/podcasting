import { assertEquals, assertRejects } from "jsr:@std/assert";
import { analyzePlaylistConflict, buildPlaylistConflictResolution } from "../../prototypes/playlist-conflict-resolution.js";
const local = { ownerId:"owner-a", playlistId:"playlist-a", revision:4, deleted:false, metadata:{name:"Local name",description:"local",is_public:false}, episodeIds:["ep-a","ep-c"] };
const server = { ownerId:"owner-a", playlistId:"playlist-a", revision:6, deleted:false, metadata:{name:"Server name",description:"server",is_public:true}, episodeIds:["ep-a","ep-b"], availableEpisodeIds:["ep-a","ep-b","ep-c"] };
function ids(){let n=0;return()=> "resolution-"+(++n);}
Deno.test("conflict analysis identifies divergent metadata and membership",()=>{
 const a=analyzePlaylistConflict({local,server});
 assertEquals(a.kind,"revision-conflict");assertEquals(a.metadataChanged,true);
 assertEquals(a.localOnlyEpisodeIds,["ep-c"]);assertEquals(a.serverOnlyEpisodeIds,["ep-b"]);
 assertEquals(a.canKeepDevice,true);
});
Deno.test("keep-server and cancel produce no writes",()=>{
 assertEquals(buildPlaylistConflictResolution({local,server,choice:"keep-server"}).operations,[]);
 assertEquals(buildPlaylistConflictResolution({local,server,choice:"cancel"}).state,"cancelled");
});
Deno.test("keep-device builds ordered fresh-ID mutation plan from server revision",()=>{
 const p=buildPlaylistConflictResolution({local,server,choice:"keep-device",operationIdFactory:ids()});
 assertEquals(p.state,"confirmation-required");
 assertEquals(p.operations.map(x=>x.type),["playlist.update","episode.add","episode.remove","episode.reorder"]);
 assertEquals(p.operations.map(x=>x.expectedRevision),[6,7,8,9]);
 assertEquals(p.operations.map(x=>x.id),["resolution-1","resolution-2","resolution-3","resolution-4"]);
 assertEquals(p.operations.at(-1).payload.episode_ids,["ep-a","ep-c"]);
});
Deno.test("merge-memberships preserves server membership and appends local-only episodes",()=>{
 const p=buildPlaylistConflictResolution({local,server,choice:"merge-memberships",operationIdFactory:ids()});
 assertEquals(p.operations.map(x=>x.type),["episode.add","episode.reorder"]);
 assertEquals(p.operations.at(-1).payload.episode_ids,["ep-a","ep-b","ep-c"]);
});
Deno.test("unavailable local episodes block device-preserving resolutions",()=>{
 const stale={...server,availableEpisodeIds:["ep-a","ep-b"]};
 const p=buildPlaylistConflictResolution({local,server:stale,choice:"keep-device",operationIdFactory:ids()});
 assertEquals(p.state,"blocked");assertEquals(p.reason,"local-episodes-unavailable");
});
Deno.test("deleted server playlist blocks keep-device and merge",()=>{
 const deleted={...server,deleted:true};
 assertEquals(buildPlaylistConflictResolution({local,server:deleted,choice:"keep-device",operationIdFactory:ids()}).reason,"server-playlist-deleted");
});
Deno.test("cross-account, malformed snapshots, and duplicate generated IDs fail closed",async()=>{
 await assertRejects(()=>Promise.resolve(analyzePlaylistConflict({local,server:{...server,ownerId:"owner-b"}})),Error,"mismatch");
 await assertRejects(()=>Promise.resolve(analyzePlaylistConflict({local,server:{...server,availableEpisodeIds:["ep-a","ep-a"]}})),TypeError,"availableEpisodeIds");
 let n=0;
 await assertRejects(()=>Promise.resolve(buildPlaylistConflictResolution({local,server,choice:"keep-device",operationIdFactory:()=>{n++;return "same";}})),Error,"unique");
});
