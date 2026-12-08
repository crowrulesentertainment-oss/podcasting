import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.155-server-contract-hardening.sql",import.meta.url));
Deno.test("Phase 3.155 verifies exact delete replay and rejects delayed tombstone writes",()=>{
 assertStringIncludes(sql,"exact delete replay after tombstone changed response");
 assertStringIncludes(sql,"write after delete accepted");
 assertStringIncludes(sql,"playlist_deleted");
});
Deno.test("Phase 3.155 verifies owner-scoped idempotency keys",()=>{
 assertStringIncludes(sql,"Same operation UUID is valid independently for a different authenticated owner");
 assertStringIncludes(sql,"cross-owner operation UUID was not isolated");
 assertStringIncludes(sql,"owner_id,operation_id");
});
Deno.test("Phase 3.155 verifies deterministic no-op revisions and replay ledger",()=>{
 for(const phrase of ["identical metadata update incremented revision","empty reorder incremented revision","identical reorder incremented revision","accepted no-op did not persist idempotency acknowledgement"])assertStringIncludes(sql,phrase);
});
Deno.test("Phase 3.155 verifies contiguous ordered membership and isolated fixture",()=>{
 assertStringIncludes(sql,"reorder positions are not a contiguous canonical sequence");
 assertStringIncludes(sql,"security invoker");
 assertStringIncludes(sql,"enable row level security");
 assertStringIncludes(sql,"rollback;");
 assert(!sql.includes("supabase.com"));
});
