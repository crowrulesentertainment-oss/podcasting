import {assert,assertEquals,assertStringIncludes} from "jsr:@std/assert";
import {appendPlaylistRecoveryAudit,buildPlaylistRecoveryAuditReport,createPlaylistRecoveryAuditEntry} from "../../prototypes/playlist-recovery-audit.js";
Deno.test("Phase 3.144 audit entries allow only known event and status values",()=>{
 assertEquals(createPlaylistRecoveryAuditEntry({type:"unknown",status:"approved_demo_only"}),null);
 assertEquals(createPlaylistRecoveryAuditEntry({type:"approval_recorded",status:"sent"}),null);
 const entry=createPlaylistRecoveryAuditEntry({type:"approval_recorded",status:"approved_demo_only",actionRef:"recovery-1",operationRef:"operation-1",at:"2026-12-08T00:00:00Z"});
 assert(entry);assertEquals(entry.actionRef,"recovery-1");
});
Deno.test("Phase 3.144 audit append assigns generated refs and caps history",()=>{
 let entries: Array<Record<string, unknown>>=[];
 for(let i=0;i<205;i++){const next=appendPlaylistRecoveryAudit(entries,{type:"recovery_previewed",status:"proposed",actionRef:"recovery-1",operationRef:"operation-1",at:"2026-12-08T00:00:00Z"});entries=next.entries;}
 assertEquals(entries.length,200);assertEquals(entries.at(-1)?.eventRef,"audit-205");
});
Deno.test("Phase 3.144 report exports allowlisted fields only",()=>{
 const report=buildPlaylistRecoveryAuditReport([{eventRef:"attacker-ref",type:"approval_recorded",status:"approved_demo_only",actionRef:"recovery-2",operationRef:"operation-3",at:"2026-12-08T00:00:00Z",ownerId:"secret",playlistId:"private",payload:{x:1},rawError:"secret"}],"2026-12-08T01:00:00Z");
 assertEquals(report.environment,"synthetic-demo");assertEquals(report.eventCount,1);
 const serialized=JSON.stringify(report);for(const bad of ["attacker-ref","ownerId","playlistId","payload","rawError","secret","private"])assert(!serialized.includes(bad));
 assertStringIncludes(serialized,"recovery-2");
});
Deno.test("Phase 3.144 invalid timestamps and refs are withheld",()=>{
 const report=buildPlaylistRecoveryAuditReport([{type:"record_discarded",status:"discarded",actionRef:"real-user-id",operationRef:"operation-1",at:"not-a-date"}]);
 assertEquals(report.eventCount,0);
});
