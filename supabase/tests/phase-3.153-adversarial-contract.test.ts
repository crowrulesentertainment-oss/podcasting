import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.153-adversarial-contract.sql",import.meta.url));
Deno.test("Phase 3.153 rejects null and unknown action names",()=>{
 assertStringIncludes(sql,"p_action is null or p_action not in");
 assertStringIncludes(sql,"null action accepted");
 assertStringIncludes(sql,"unknown action accepted");
});
Deno.test("Phase 3.153 rejects malformed revisions, UUIDs, and exact-key violations",()=>{
 for(const phrase of ["zero revision accepted","malformed episode UUID accepted","extra update payload key accepted","duplicate reorder member accepted"])assertStringIncludes(sql,phrase);
});
Deno.test("Phase 3.153 proves rejected requests do not mutate or consume idempotency records",()=>{
 assertStringIncludes(sql,"invalid request changed playlist revision");
 assertStringIncludes(sql,"invalid request consumed idempotency ledger");
 assertStringIncludes(sql,"altered idempotency request accepted");
});
Deno.test("Phase 3.153 retains isolated SECURITY INVOKER and RLS boundaries",()=>{
 for(const phrase of ["create schema phase3150","security invoker","enable row level security","phase3150_auth.uid()","anon can execute"])assertStringIncludes(sql,phrase);
 assert(!sql.includes("supabase.com"));
});
