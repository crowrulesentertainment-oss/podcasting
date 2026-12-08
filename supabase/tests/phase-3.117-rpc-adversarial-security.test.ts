import { assertStringIncludes, assertEquals } from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.115-synthetic-collection-schema-rpc.sql",import.meta.url));
Deno.test("RPC rejects NULL control fields and malformed payloads",()=>{
 for(const s of ["p_expected_revision is null","p_action is null","p_payload is null","pg_column_size(p_payload)>4096","(select count(*) from jsonb_object_keys(p_payload))<>2","(select count(*) from jsonb_object_keys(p_payload))<>1","(select count(*) from jsonb_object_keys(p_payload))<>0","jsonb_array_length(p_payload->'show_ids')>500"]) assertStringIncludes(sql,s);
 for(const s of ["NULL expected revision was accepted","NULL action was accepted","unknown payload key was accepted","oversized payload was accepted","delete payload fields were accepted"]) assertStringIncludes(sql,s);
});
Deno.test("idempotency compares exact canonical JSONB request rather than a weak digest",()=>{
 assertStringIncludes(sql,"request jsonb not null");
 assertStringIncludes(sql,"if v_old.request<>v_request");
 assertEquals(sql.includes("md5("),false);
 assertEquals(sql.includes("request_hash"),false);
});
Deno.test("synthetic auth helper is isolated and function remains invoker with least privilege",()=>{
 assertStringIncludes(sql,"create schema phase3115_auth");
 assertStringIncludes(sql,"phase3115_auth.uid()");
 assertEquals(sql.includes("create or replace function auth.uid()"),false);
 assertStringIncludes(sql,"security invoker");
 assertStringIncludes(sql,"revoke all on function phase3115.apply_operation");
 assertStringIncludes(sql,"grant execute on function phase3115.apply_operation");
});
Deno.test("Phase 3.118 API wrapper normalizes success, conflict, and safe errors",()=>{
 for(const s of ["create function phase3115.apply_operation_api","'outcome','acknowledged'","'outcome','conflict'","'UNAUTHENTICATED'","'FORBIDDEN'","'INVALID_ARGUMENT'","'RESOURCE_NOT_FOUND'","'ALREADY_EXISTS'","'INVALID_REFERENCE'","'RETRYABLE_CONFLICT'","'RETRYABLE_DATABASE'","'RETRYABLE_BUSY'","'RETRYABLE_CANCELLED'","'INTERNAL_ERROR'"]) assertStringIncludes(sql,s);
 assertStringIncludes(sql,"get stacked diagnostics v_state = returned_sqlstate");
 assertStringIncludes(sql,"revoke all on function phase3115.apply_operation_api");
 assertStringIncludes(sql,"grant execute on function phase3115.apply_operation_api");
});
Deno.test("Phase 3.118 API boundary does not expose raw SQL error messages",()=>{
 const start=sql.indexOf("create function phase3115.apply_operation_api");
 const end=sql.indexOf("$api$;",start);
 const api=sql.slice(start,end);
 assertEquals(api.includes("sqlerrm"),false);
 assertEquals(api.includes("message_text"),false);
 assertEquals(api.includes("detail"),false);
 for(const s of ["API acknowledgement envelope invalid","API conflict envelope invalid","API validation envelope invalid","API not-found envelope invalid","API duplicate envelope invalid","API unauthenticated envelope invalid"]) assertStringIncludes(sql,s);
});
