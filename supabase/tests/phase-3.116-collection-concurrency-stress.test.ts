import { assertStringIncludes } from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.115-synthetic-collection-schema-rpc.sql",import.meta.url));
const sh=await Deno.readTextFile(new URL("./phase-3.116-collection-concurrency-stress.sh",import.meta.url));
Deno.test("stress mode exposes the same Phase 3.115 RPC for independent sessions",()=>{for(const s of ["phase3115_stress_mode","pg_advisory_xact_lock","for update","phase3115.apply_operation"])assertStringIncludes(sql+"\n"+sh,s);});
Deno.test("multi-session harness covers replay, revision races, owner namespace, rollback, and delete race",()=>{for(const s of ["reconnect retry","same-revision race","owner-scoped idempotency","changed-payload replay","select 1/0","Delete versus add race"])assertStringIncludes(sh,s);});
