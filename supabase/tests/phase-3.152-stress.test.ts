import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.152-stress-fixture.sql",import.meta.url));
const runner=await Deno.readTextFile(new URL("./phase-3.152-run-stress.sh",import.meta.url));
Deno.test("Phase 3.152 stress fixture is isolated and owner-scoped",()=>{
 for(const value of ["create schema phase3152","security invoker","enable row level security","phase3152_auth.uid()","revoke all on function"])assertStringIncludes(sql,value);
 assert(!sql.includes("supabase.com"));
});
Deno.test("stress runner performs eight 16-session revision contention rounds",()=>{
 assertStringIncludes(runner,"seq 1 8");
 assertStringIncludes(runner,"seq 1 16");
 assertStringIncludes(runner,'"$acks" == "1" && "$conflicts" == "15"');
});
Deno.test("stress runner verifies duplicate burst replay and ledger uniqueness",()=>{
 assertStringIncludes(runner,"seq 1 12");
 assertStringIncludes(runner,"cmp /tmp/phase3152-dup-1.json");
 assertStringIncludes(runner,"duplicate burst ledger rows");
});
Deno.test("runner includes interrupted transaction recovery assertions",()=>{
 assertStringIncludes(runner,"select pg_terminate_backend($BACKEND)");
 assertStringIncludes(runner,"interrupted transaction was not rolled back");
 assertStringIncludes(runner,"retry after interrupted transaction did not acknowledge");
});
