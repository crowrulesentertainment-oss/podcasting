import { assertStringIncludes, assertEquals } from "jsr:@std/assert";
const sql = await Deno.readTextFile(new URL("./phase-3.115-synthetic-collection-schema-rpc.sql", import.meta.url));
Deno.test("Phase 3.115 candidate is synthetic-only and binds collections to UUID show catalog",()=>{
 assertStringIncludes(sql,"create schema phase3115");
 assertStringIncludes(sql,"id uuid primary key");
 assertStringIncludes(sql,"show_id uuid not null references phase3115.podcasts(id)");
 assertStringIncludes(sql,"security invoker");
 assertStringIncludes(sql,"phase3115_auth.uid()");
 assertEquals(sql.includes("create or replace function auth.uid()"),false);
 assertStringIncludes(sql,"enable row level security");
 assertStringIncludes(sql,"revoke all on function phase3115.apply_operation");
 assertStringIncludes(sql,"grant execute on function phase3115.apply_operation");
 assertStringIncludes(sql,"primary key(owner_id,operation_id)");
 assertStringIncludes(sql,"deferrable initially deferred");
 assertStringIncludes(sql,"rollback;");
 assertEquals(sql.includes("create extension"),false);
});
Deno.test("candidate contract covers stale revision, idempotency, published-only membership, and account isolation",()=>{
 for(const value of ["'conflict'","idempotent retry failed","stale revision not rejected","draft show was accepted","cross-account RLS leak","cross-owner write was accepted","request jsonb not null","pg_advisory_xact_lock"]) assertStringIncludes(sql,value);
});
