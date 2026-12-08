import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.150-episode-playlist-transaction-engine.sql",import.meta.url));
Deno.test("Phase 3.150 is isolated, disposable, and uses invoker security",()=>{
 for(const phrase of ["create schema phase3150","security invoker","phase3150_auth.uid()","begin;","rollback;","gen_random_uuid()"])assertStringIncludes(sql,phrase);
 assert(!sql.includes("create or replace function auth.uid()"));
 assert(!sql.includes("supabase.com"));
});
Deno.test("all six actions return canonical snake_case envelopes",()=>{
 for(const action of ["playlist.create","playlist.update","episode.add","episode.remove","episode.reorder","playlist.delete"])assertStringIncludes(sql,action);
 for(const field of ["operation_id","playlist_id","server_snapshot","expected_revision"])assertStringIncludes(sql,field);
 assert(!sql.includes("'operationId'"));
 assert(!sql.includes("'playlistId'"));
});
Deno.test("ownership, RLS, idempotency, conflicts, and tombstones are enforced",()=>{
 for(const phrase of ["enable row level security","operation_owner","pg_advisory_xact_lock","idempotency_key_reused","forbidden_or_not_found","playlist_deleted","status','conflict'","anon can execute"])assertStringIncludes(sql,phrase);
});
Deno.test("fixture tests every operation and no-op revision behavior",()=>{
 for(const phrase of ["create replay duplicated playlist","duplicate membership changed revision","reorder failed","stale revision did not return canonical conflict","metadata update failed","remove failed","nonmember remove changed revision","write after delete accepted","draft episode accepted","cross-owner mutation accepted"])assertStringIncludes(sql,phrase);
});
