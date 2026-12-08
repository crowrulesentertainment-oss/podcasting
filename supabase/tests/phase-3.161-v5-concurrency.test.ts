import {assert,assertStringIncludes} from "jsr:@std/assert";
const fixture=await Deno.readTextFile(new URL("./phase-3.161-v5-concurrency-fixture.sql",import.meta.url));
const runner=await Deno.readTextFile(new URL("./phase-3.161-run-v5-concurrency.sh",import.meta.url));
Deno.test("Phase 3.161 reuses the complete v5 SECURITY INVOKER engine in disposable PostgreSQL",()=>{
 for(const value of ["phase3160.create_playlist","phase3160.apply_operation","security invoker","phase3160_private.operations","cr_podcast_playlists_v5","cr_podcast_playlist_items_v5"])assertStringIncludes(fixture,value);
 assert(!fixture.includes("rollback;"));
 assert(!fixture.includes("create schema public"));
});
Deno.test("synthetic fixture includes dedicated race, tombstone, and 500-membership datasets",()=>{
 for(const value of ["16110000-0000-4000-8000-000000000001","16110000-0000-4000-8000-000000000002","16110000-0000-4000-8000-000000000003","generate_series(1,501)","generate_series(1,500)"])assertStringIncludes(fixture,value);
});
Deno.test("runner covers simultaneous expected-revision race and duplicate idempotent replay",()=>{
 for(const value of ["seq 1 12","revision race expected 1 ack/11 conflicts","cmp","ledger","phase3160.apply_operation"])assertStringIncludes(runner,value);
});
Deno.test("runner covers cross-owner operation key reuse, delete/update race, rollback, and capacity",()=>{
 for(const value of ["16130000-0000-4000-8000-000000000101","delete/update race did not end tombstoned","injected pre-commit failure","retry after rollback invariant failed","playlist_capacity_reached","\"$members\" == \"500\""])assertStringIncludes(runner,value);
});
Deno.test("all runner database endpoints are disposable CI defaults",()=>{
 assertStringIncludes(runner,'PGHOST="${PGHOST:-localhost}"');
 assertStringIncludes(runner,'PGUSER="${PGUSER:-postgres}"');
 assert(!runner.includes("cevylpnoexugwgygvtgu"));
 assert(!runner.includes("supabase.co"));
});
