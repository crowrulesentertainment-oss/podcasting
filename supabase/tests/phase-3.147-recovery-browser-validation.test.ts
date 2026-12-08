import {assert,assertStringIncludes} from "jsr:@std/assert";
const html=await Deno.readTextFile(new URL("../../prototypes/playlist-recovery-browser-validation.html",import.meta.url));
Deno.test("Phase 3.147 harness provides synthetic persistence and browser checks",()=>{
 for(const value of ["crowrules-phase3147-browser-validation","IndexedDB write/read/delete","Local storage round trip","Web Locks","Secure UUID","prepare-reload","Reload persistence"])assertStringIncludes(html,value);
});
Deno.test("Phase 3.147 harness includes manual two-tab lock gate and report export",()=>{
 for(const value of ["Two-tab locking check","Run lock contention test","Export validation report","cross-tab check remains manual","production authorization"])assertStringIncludes(html,value);
});
Deno.test("Phase 3.147 harness remains isolated and has explicit cleanup",()=>{
 assertStringIncludes(html,"Delete synthetic test data");assertStringIncludes(html,"indexedDB.deleteDatabase(DB)");
 assert(!html.includes("fetch("));assert(!html.includes("supabase.from("));assert(!html.includes("innerHTML"));
 assertStringIncludes(html,"synthetic-only");assertStringIncludes(html,"does not connect to accounts");
});

Deno.test("Phase 3.147 reload marker survives validation report refreshes",()=>{
 assertStringIncludes(html,"crowrules-phase3147-reload-marker");
 assertStringIncludes(html,"record?.value===marker.value");
 assertStringIncludes(html,"localStorage.removeItem(RELOAD_KEY)");
});
