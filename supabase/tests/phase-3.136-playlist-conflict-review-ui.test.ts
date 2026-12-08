import { assertStringIncludes } from "jsr:@std/assert";
const html = await Deno.readTextFile(new URL("../../prototypes/listener-studio-playlist-conflict-review.html", import.meta.url));
Deno.test("Phase 3.136 review UI exposes all four resolution choices",()=>{
 for(const text of ["keep-server","keep-device","merge-memberships","cancel"]) assertStringIncludes(html,text);
});
Deno.test("Phase 3.136 UI uses guarded review and confirmation modules",()=>{
 assertStringIncludes(html,"reviewPlaylistConflict");assertStringIncludes(html,"confirmPlaylistConflict");
 assertStringIncludes(html,"fetchLatest");assertStringIncludes(html,"No Supabase connection");
});
Deno.test("Phase 3.136 UI makes simulation-only boundary visible",()=>{
 assertStringIncludes(html,"SIMULATION ONLY");assertStringIncludes(html,"simulationOnly:true");
 assertStringIncludes(html,"No changes have been sent.");
});
Deno.test("Phase 3.136 UI compares metadata, membership, and unavailable episodes",()=>{
 for(const text of ["Metadata changed","Episode membership changed","Only on this device","Only on server","Unavailable local episodes"]) assertStringIncludes(html,text);
});
