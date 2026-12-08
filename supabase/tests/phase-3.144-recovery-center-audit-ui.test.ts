import {assert,assertStringIncludes} from "jsr:@std/assert";
const html=await Deno.readTextFile(new URL("../../prototypes/playlist-conflict-recovery-center.html",import.meta.url));
Deno.test("Phase 3.144 recovery center exposes local audit and export",()=>{
 for(const value of ["Recovery audit trail","export-audit","playlist-recovery-audit.js","crowrules-phase3144-recovery-audit","buildPlaylistRecoveryAuditReport","approval_declined","approval_recorded","record_discarded"])assertStringIncludes(html,value);
 assert(!html.includes("fetch("));assert(!html.includes("supabase.from("));assert(!html.includes("innerHTML"));
});
