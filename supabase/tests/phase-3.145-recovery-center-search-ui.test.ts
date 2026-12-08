import {assert,assertStringIncludes} from "jsr:@std/assert";
const html=await Deno.readTextFile(new URL("../../prototypes/playlist-conflict-recovery-center.html",import.meta.url));
Deno.test("Phase 3.145 recovery center exposes search, filters, summaries and separate exports",()=>{
 for(const value of ["audit-search","audit-type","audit-status","audit-from","audit-to","audit-summary","clear-audit-filters","export-audit","export-all-audit","filterPlaylistRecoveryAudit","summarizePlaylistRecoveryAudit"])assertStringIncludes(html,value);
 assertStringIncludes(html,"Export filtered report");assertStringIncludes(html,"Export all events");
});
Deno.test("Phase 3.145 filtering remains local and safely rendered",()=>{
 assertStringIncludes(html,'addEventListener("input",renderAudit)');
 assertStringIncludes(html,"textContent");
 assert(!html.includes("fetch("));assert(!html.includes("supabase.from("));assert(!html.includes("innerHTML"));
});
