import { assert, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
const html = await Deno.readTextFile("prototypes/playlist-sync-health-dashboard.html");
Deno.test("Phase 3.139 dashboard exposes required queue health metrics", () => {
  for (const value of ["Pending operations","Successfully synced","Retryable failures","Conflicts to review","Connectivity","Last successful sync","Queue condition","Operation queue"]) assertStringIncludes(html,value);
});
Deno.test("Phase 3.139 dashboard clearly labels synthetic-only isolation", () => {
  for (const value of ["Isolated demo data only","synthetic-playlist-sync-health-demo","liveConnection:false","not connected to a CrowRules account","No automatic sync"]) assertStringIncludes(html,value);
  assert(!html.includes("cevylpnoexugwgygvtgu"));
});
Deno.test("Phase 3.139 dashboard has inspect, filter, refresh, and export controls", () => {
  for (const value of ['id="filter"','id="refresh"','id="export"','Inspect','createObjectURL','crowrules-playlist-sync-demo-diagnostics.json']) assertStringIncludes(html,value);
});
Deno.test("Phase 3.139 dashboard avoids network calls and production mutation adapters", () => {
  assert(!html.includes("fetch("));
  assert(!html.includes("createClient("));
  assert(!html.includes("supabase.from("));
  assert(!html.includes("navigator.sendBeacon"));
});
Deno.test("Phase 3.139 dashboard renders record content as text, not HTML injection", () => {
  assertStringIncludes(html,"textContent");
  assertStringIncludes(html,"replaceChildren()");
  assert(!html.includes("innerHTML"));
  assert(html.includes('addEventListener("click"'));
});
