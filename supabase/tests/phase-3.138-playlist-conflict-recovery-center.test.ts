import {assertStringIncludes,assertStringExcludes} from "jsr:@std/assert";
const html=await Deno.readTextFile(new URL("../../prototypes/playlist-conflict-recovery-center.html",import.meta.url));
Deno.test("Phase 3.138 recovery center provides list, inspect, reopen, review and discard controls",()=>{
 for(const value of ["refresh","Inspect","Reopen review","Mark reviewed","Discard saved record","Create sample unresolved conflict"])assertStringIncludes(html,value);
});
Deno.test("Phase 3.138 uses the Phase 3.137 owner-scoped persistence API",()=>{
 assertStringIncludes(html,"createIndexedDbPlaylistConflictStore");assertStringIncludes(html,"createPlaylistConflictRecovery");
 assertStringIncludes(html,'recovery.list(OWNER)');assertStringIncludes(html,'recovery.load'); // record inspection uses the persisted list snapshot
 assertStringIncludes(html,'recovery.remove(OWNER,record.playlistId)');assertStringIncludes(html,'recovery.save(OWNER,next)');
});
Deno.test("Phase 3.138 is clearly synthetic and has no production network integration",()=>{
 for(const value of ["Standalone demo mode","crowrules-demo-account-only","crowrules-phase3138-recovery-center-demo","does not connect to CrowRules accounts, Supabase"])assertStringIncludes(html,value);
 assertStringExcludes(html,"fetch(");assertStringExcludes(html,"service_role");assertStringExcludes(html,"cevylpnoexugwgygvtgu");
});
Deno.test("Phase 3.138 safely renders record text without injecting HTML",()=>{
 assertStringIncludes(html,"textContent");assertStringIncludes(html,"replaceChildren()");
 assertStringExcludes(html,"innerHTML");
});
