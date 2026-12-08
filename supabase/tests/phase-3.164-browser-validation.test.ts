// @ts-nocheck
import {assertStringIncludes,assert} from "jsr:@std/assert";
Deno.test("Phase 3.164 browser validation harness is synthetic and includes required checks",async()=>{
 const html=await Deno.readTextFile(new URL("../../prototypes/phase-3.164-browser-validation.html",import.meta.url));
 for(const term of ["isSecureContext","indexedDB","navigator.locks","BroadcastChannel","crypto.randomUUID","navigator.storage?.estimate","reload-marker","crowrules-phase3164-shared-test","validation-report.json","episode-playlist-sync-boundary.js","sendEpisodePlaylistOperation"])assertStringIncludes(html,term);
 assert(!html.includes("createClient("));assert(!html.includes("supabase.from("));assert(!html.includes("service_role"));
});
