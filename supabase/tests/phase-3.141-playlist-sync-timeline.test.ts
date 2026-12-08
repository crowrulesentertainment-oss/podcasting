import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildPlaylistSyncTimeline, filterPlaylistSyncTimeline, summarizePlaylistSyncTimeline } from "../../prototypes/playlist-sync-timeline.js";
const events=[
 {type:"acknowledged",recordIndex:0,at:"2026-12-07T18:42:00-08:00",accountId:"private"},
 {type:"queued",recordIndex:1,at:"2026-12-07T18:46:00-08:00"},
 {type:"send_failed",recordIndex:2,at:"2026-12-07T18:39:00-08:00"},
 {type:"conflict_detected",recordIndex:3,at:"2026-12-07T18:31:00-08:00"},
 {type:"queued",recordIndex:99,at:"2026-12-07T18:30:00-08:00"},
 {type:"private_event",recordIndex:0,at:"2026-12-07T18:20:00Z"},
 {type:"recovered",recordIndex:0,at:"not-a-date"}
];
Deno.test("Phase 3.141 builds a chronological allowlisted activity timeline",()=>{
 const timeline=buildPlaylistSyncTimeline({events,operationCount:4});
 assertEquals(timeline.map(x=>x.type),["conflict_detected","send_failed","acknowledged","queued"]);
 assertEquals(timeline[0].operationRef,"operation-4");
 assertEquals(timeline[1].stage,"failed");
 assertEquals(timeline[2].stage,"complete");
 assertEquals(timeline[3].operationRef,"operation-2");
 assert(!JSON.stringify(timeline).includes("private"));
});
Deno.test("timeline filters by event type, operation reference, and search text",()=>{
 const timeline=buildPlaylistSyncTimeline({events,operationCount:4});
 assertEquals(filterPlaylistSyncTimeline(timeline,{type:"send_failed"}).length,1);
 assertEquals(filterPlaylistSyncTimeline(timeline,{operationRef:"operation-4"}).length,1);
 assertEquals(filterPlaylistSyncTimeline(timeline,{query:"acknowledged"}).length,1);
 assertEquals(filterPlaylistSyncTimeline(timeline,{query:"no-match"}).length,0);
});
Deno.test("timeline summary counts lifecycle stages and latest timestamp",()=>{
 const timeline=buildPlaylistSyncTimeline({events,operationCount:4});
 const summary=summarizePlaylistSyncTimeline(timeline);
 assertEquals(summary.total,4);
 assertEquals(summary.failed,1);
 assertEquals(summary.conflicts,1);
 assertEquals(summary.completed,1);
 assertEquals(summary.queued,1);
 assertEquals(summary.latestEventAt,"2026-12-08T02:46:00.000Z");
});
Deno.test("timeline rejects malformed dates and unknown lifecycle events",()=>{
 assertEquals(buildPlaylistSyncTimeline({events:[{type:"queued",at:"yesterday"},{type:"new_event",at:"2026-12-07T00:00:00Z"}],operationCount:0}),[]);
});
