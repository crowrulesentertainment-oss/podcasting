import { assert, assertStringIncludes } from "jsr:@std/assert";
const page = await Deno.readTextFile(new URL("../../prototypes/playlist-full-sync-browser-validation.html", import.meta.url));
Deno.test("Phase 3.131 browser harness uses real IndexedDB and Web Locks with synthetic adapters", () => {
  assertStringIncludes(page, 'from "./playlist-create-indexeddb.js"');
  assertStringIncludes(page, 'from "./collection-sync-indexeddb.js"');
  assertStringIncludes(page, 'from "./playlist-sync-handoff.js"');
  assertStringIncludes(page, 'from "./playlist-full-sync-integration.js"');
  assertStringIncludes(page, 'function deleteDb(name)');
  assertStringIncludes(page, 'indexedDB.deleteDatabase(name)');
  assertStringIncludes(page, 'navigator.locks.request');
  assertStringIncludes(page, 'phase3131-server-generated-uuid');
  assertStringIncludes(page, 'status:"acknowledged"');
  assertStringIncludes(page, 'addEventListener("online"');
  assertStringIncludes(page, 'addEventListener("offline"');
  assertStringIncludes(page, 'offlineResult.state!=="offline"');
  assertStringIncludes(page, 'id="copyReport"');\n  assertStringIncludes(page, 'id="downloadReport"');\n  assertStringIncludes(page, 'function buildReport()');\n  assertStringIncludes(page, 'twoTabLockResult');\n  assertStringIncludes(page, 'navigator.clipboard.writeText(reportText())');\n  assert(!page.includes("supabase.co"), "Browser harness must not call Supabase");
  assert(!page.includes("service_role"), "Browser harness must not contain service-role credentials");
});
