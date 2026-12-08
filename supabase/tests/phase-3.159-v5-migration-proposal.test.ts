import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.159-v5-migration-proposal.sql",import.meta.url));
Deno.test("Phase 3.159 migration rehearsal is synthetic and transactional",()=>{
 for(const s of ["begin;","rollback;","create schema phase3159","NEVER apply this file to hosted Supabase","cr_podcast_playlists_v5","cr_podcast_playlist_items_v5"])assertStringIncludes(sql,s);
 assert(!sql.includes("create schema public"));
 assert(!sql.includes("supabase.com"));
});
Deno.test("additive parent migration preserves legacy IDs and adds revision and tombstone",()=>{
 for(const s of ["add column revision bigint not null default 1","add column deleted_at timestamptz","revision_positive","legacy parent data changed","legacy ordering changed","legacy playlist rows lost","legacy memberships lost"])assertStringIncludes(sql,s);
});
Deno.test("private owner-scoped idempotency ledger is isolated from anon",()=>{
 for(const s of ["phase3159_private.cr_podcast_playlist_operations","primary key(user_id,operation_id)","playlist_operations_owner","revoke all on schema phase3159_private from anon,public","anon can read private operation ledger","operation ledger leaked across owners"])assertStringIncludes(sql,s);
});
Deno.test("proposed least privilege retains public SELECT while removing anon DML",()=>{
 for(const s of ["revoke insert,update,delete,references,trigger,truncate","grant select on phase3159.cr_podcast_playlists_v5","anon DML still granted","public playlist read removed"])assertStringIncludes(sql,s);
});
Deno.test("tombstones hide membership via parent policies without deleting rows or altering cascade",()=>{
 for(const s of ["p.deleted_at is null","tombstone physically removed memberships","playlist cascade changed","drop policy v5_items_read","drop policy v5_playlists_read"])assertStringIncludes(sql,s);
});
