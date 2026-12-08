import {assert,assertStringIncludes} from "jsr:@std/assert";
const doc=await Deno.readTextFile("docs/PHASE-3.149-EPISODE-PLAYLIST-SERVER-CONTRACT.md");
const adapter=await Deno.readTextFile("prototypes/episode-playlist-sync-boundary.js");
Deno.test("Phase 3.149 defines all six exact action payloads and revision rules",()=>{
 for(const action of ["playlist.create","playlist.update","episode.add","episode.remove","episode.reorder","playlist.delete"])assertStringIncludes(doc,action);
 assertStringIncludes(doc,"expected_revision");
 assertStringIncludes(doc,"positive integer");
 assertStringIncludes(doc,"ordered_episode_ids");
 assertStringIncludes(doc,"complete array");
});
Deno.test("canonical server responses match Phase 3.148 snake_case adapter",()=>{
 for(const field of ["operation_id","playlist_id","server_snapshot","acknowledged","conflict"])assertStringIncludes(doc,field);
 assertStringIncludes(doc,"currently returns camelCase");
 assertStringIncludes(adapter,"response.operation_id");
 assertStringIncludes(adapter,"response.playlist_id");
 assertStringIncludes(adapter,"response.server_snapshot");
 assert(!adapter.includes("response.operationId"));
 assert(!adapter.includes("response.playlistId"));
});
Deno.test("transaction, idempotency, and concurrency requirements are explicit",()=>{
 for(const phrase of ["Exact canonical request match","Concurrent duplicates serialize","same revision","same transaction","Atomic reorder","tombstone","rolls back","Rate-limit"])assertStringIncludes(doc,phrase);
});
Deno.test("security and production safety gates are explicit",()=>{
 for(const phrase of ["auth.uid()","caller-supplied owner fields","SECURITY INVOKER","RLS","PUBLIC/anon","defaults OFF","explicit user approval","No dual-write"])assertStringIncludes(doc,phrase);
});
Deno.test("server contract separates design from implementation and production",()=>{
 assertStringIncludes(doc,"disposable PostgreSQL");
 assertStringIncludes(doc,"next phase, not yet built");
 assertStringIncludes(doc,"production writer");
});
