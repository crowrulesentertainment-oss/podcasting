import {assert,assertStringIncludes} from "jsr:@std/assert";
const html=await Deno.readTextFile(new URL("../../prototypes/playlist-conflict-recovery-center.html",import.meta.url));
Deno.test("Phase 3.146 recovery center displays browser readiness and storage estimates",()=>{
 for(const value of ["readiness-heading","readiness-status","readiness-summary","readiness-checks","assessPlaylistRecoveryReadiness","navigator.storage?.estimate","navigator.locks?.request","Production ready: No"])assertStringIncludes(html,value);
});
Deno.test("Phase 3.146 readiness checks are read-only and safely rendered",()=>{
 assertStringIncludes(html,"replaceChildren()");assertStringIncludes(html,"textContent");
 assert(!html.includes("requestPersistent"));assert(!html.includes("fetch("));assert(!html.includes("supabase.from("));assert(!html.includes("innerHTML"));
});
