import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.151-concurrency-fixture.sql",import.meta.url));
const runner=await Deno.readTextFile(new URL("./phase-3.151-run-concurrency.sh",import.meta.url));
Deno.test("Phase 3.151 uses isolated schemas and SECURITY INVOKER",()=>{
 for(const s of ["create schema phase3151","security invoker","phase3151_auth.uid()","enable row level security","rollback"])assertStringIncludes(sql,s);
 assert(!sql.includes("supabase.com"));
});
Deno.test("concurrency fixture serializes same-operation replay and competing revisions",()=>{
 for(const s of ["pg_advisory_xact_lock","for update","pg_sleep(0.35)","idempotency_key_reused","status','conflict'"])assertStringIncludes(sql,s);
 for(const s of ["duplicate race incremented revision more than once","expected one ack and one conflict","cmp /tmp/phase3151-duplicate-a.json /tmp/phase3151-duplicate-b.json"])assertStringIncludes(runner,s);
});
Deno.test("injected failure verifies mutation and idempotency ledger rollback",()=>{
 for(const s of ["p_fail_after_update","injected_failure_after_revision_update","revision survived failed statement","idempotency ledger survived failed statement"])assertStringIncludes(sql,s);
});
Deno.test("runner uses separate PostgreSQL client processes and checks ownership",()=>{
 assertStringIncludes(runner,"& A=$!");
 assertStringIncludes(runner,"& B=$!");
 assertStringIncludes(runner,"cross-owner mutation unexpectedly succeeded");
 assertStringIncludes(sql,"revoke all on function phase3151.apply_operation");
});
