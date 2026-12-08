import {assert,assertStringIncludes} from "jsr:@std/assert";
const html=await Deno.readTextFile(new URL("../../prototypes/playlist-conflict-recovery-center.html",import.meta.url));
Deno.test("Phase 3.143 integrates unified recovery preview and approval history",()=>{
 for(const value of ["Unified recovery queue","plan-recovery","planPlaylistSyncRecovery","approval-history","export-approvals","APPROVAL_KEY","approved-demo-preview-only","No playlist operation will be executed"])assertStringIncludes(html,value);
});
Deno.test("Phase 3.143 demo approval is explicit and cannot execute a live operation",()=>{
 assertStringIncludes(html,'if(!confirm("Record this as a demo approval only? No playlist operation will be executed.")){');
 assertStringIncludes(html,'logAudit("approval_declined","declined",action.actionRef,action.operationRef)');
 assertStringIncludes(html,"No retry, server write, or conflict resolution was performed.");
 assert(!html.includes("executeApprovedPlaylistRecovery("));
 assert(!html.includes("fetch("));
 assert(!html.includes("supabase.from("));
});
Deno.test("Phase 3.143 approval history is bounded and uses a dedicated synthetic browser key",()=>{
 assertStringIncludes(html,"crowrules-phase3143-demo-approval-history");
 assertStringIncludes(html,"slice(-100)");
 assertStringIncludes(html,'environment:"synthetic-demo"');
 assertStringIncludes(html,"textContent");
 assert(!html.includes("innerHTML"));
});
