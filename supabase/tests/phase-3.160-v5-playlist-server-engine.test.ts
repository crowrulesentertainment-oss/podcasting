import {assert,assertStringIncludes} from "jsr:@std/assert";
const sql=await Deno.readTextFile(new URL("./phase-3.160-v5-playlist-server-engine.sql",import.meta.url));
Deno.test("Phase 3.160 is a disposable v5-shaped SECURITY INVOKER implementation",()=>{
 for(const s of ["begin;","rollback;","create schema phase3160","create schema phase3160_private","security invoker","cr_podcast_playlists_v5","cr_podcast_playlist_items_v5","phase3160_private.operations","NEVER apply to hosted Supabase"])assertStringIncludes(sql,s);
 assert(!sql.includes("create schema public"));
 assert(!sql.includes("unique(playlist_id,position)"));
});
Deno.test("all six protocol actions and canonical response fields are implemented",()=>{
 for(const s of ["playlist.create","playlist.update","episode.add","episode.remove","episode.reorder","playlist.delete","operation_id","playlist_id","server_snapshot","expected_revision"])assertStringIncludes(sql,s);
});
Deno.test("v5 row shape, cascade behavior, and tombstone visibility are represented",()=>{
 for(const s of ["user_id uuid not null","created_at timestamptz","updated_at timestamptz","added_at timestamptz","on delete cascade","deleted_at","playlist_public_read","item_public_read"])assertStringIncludes(sql,s);
});
Deno.test("operation ledger is private, owner-scoped, and replay-safe",()=>{
 for(const s of ["phase3160_private.operations","primary key(user_id,operation_id)","operation_owner","pg_advisory_xact_lock","idempotency_key_reused","create replay duplicated playlist"])assertStringIncludes(sql,s);
});
Deno.test("reorder is one set-based update and does not rely on position uniqueness",()=>{
 const fn=sql.indexOf("create function phase3160.apply_operation");
 const add=sql.indexOf("if p_action='episode.add' then",fn);
 const i=sql.indexOf("elsif p_action='episode.reorder' then",add);
 const j=sql.indexOf("elsif p_action='playlist.update' then",i);
 const body=sql.slice(i,j);
 assertStringIncludes(body,"update phase3160.cr_podcast_playlist_items_v5 i");
 assert(!body.includes("for "));
 assert(!sql.includes("unique(playlist_id,position)"));
});
Deno.test("owner, conflict, unpublished episode, and tombstone cases are covered",()=>{
 for(const s of ["forbidden_or_not_found","status','conflict'","episode_unavailable","playlist_deleted","cross-owner mutation accepted","draft episode accepted","write after delete accepted","anon can execute"])assertStringIncludes(sql,s);
});
