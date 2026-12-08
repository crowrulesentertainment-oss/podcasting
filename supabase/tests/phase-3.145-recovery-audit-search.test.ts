import {assertEquals} from "jsr:@std/assert";
import {filterPlaylistRecoveryAudit,summarizePlaylistRecoveryAudit} from "../../prototypes/playlist-recovery-audit.js";
const rows=[
 {eventRef:"audit-1",type:"recovery_previewed",status:"proposed",actionRef:"recovery-1",operationRef:"operation-1",at:"2026-12-01T12:00:00Z"},
 {eventRef:"audit-2",type:"approval_recorded",status:"approved_demo_only",actionRef:"recovery-2",operationRef:"operation-2",at:"2026-12-03T12:00:00Z"},
 {eventRef:"audit-3",type:"approval_declined",status:"declined",actionRef:"recovery-3",operationRef:"operation-3",at:"2026-12-04T12:00:00Z"},
 {eventRef:"audit-4",type:"conflict_reviewed",status:"reviewed",actionRef:"recovery-4",operationRef:"operation-4",at:"2026-12-05T12:00:00Z"}
];
Deno.test("Phase 3.145 search matches event type and generated references",()=>{
 assertEquals(filterPlaylistRecoveryAudit(rows,{query:"operation-2"}).map(x=>x.eventRef),["audit-2"]);
 assertEquals(filterPlaylistRecoveryAudit(rows,{query:"approval"}).map(x=>x.eventRef),["audit-3","audit-2"]);
});
Deno.test("Phase 3.145 event and status filters combine",()=>{
 assertEquals(filterPlaylistRecoveryAudit(rows,{type:"approval_recorded",status:"approved_demo_only"}).map(x=>x.eventRef),["audit-2"]);
 assertEquals(filterPlaylistRecoveryAudit(rows,{type:"approval_recorded",status:"declined"}).length,0);
});
Deno.test("Phase 3.145 date range includes both selected calendar dates",()=>{
 assertEquals(filterPlaylistRecoveryAudit(rows,{from:"2026-12-03",to:"2026-12-04"}).map(x=>x.eventRef),["audit-3","audit-2"]);
});
Deno.test("Phase 3.145 summary reports matching events and activity totals",()=>{
 const summary=summarizePlaylistRecoveryAudit(rows);
 assertEquals(summary.eventCount,4);assertEquals(summary.approvalCount,1);assertEquals(summary.declinedCount,1);assertEquals(summary.conflictReviewCount,1);assertEquals(String(summary.latestAt),"2026-12-05T12:00:00Z");
});
Deno.test("Phase 3.145 malformed records are excluded from filtering and summary",()=>{
 const malformed=[...rows,{type:"unknown",status:"sent",at:"not-a-date"}];
 assertEquals(filterPlaylistRecoveryAudit(malformed).length,4);assertEquals(summarizePlaylistRecoveryAudit(malformed).eventCount,4);
});
