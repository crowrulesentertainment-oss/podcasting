import {assert,assertEquals} from "jsr:@std/assert";
const source=await Deno.readTextFile(new URL("../../assets/js/listener-studio.js",import.meta.url));
const tableHeader="cr_podcast_playlists_v5";
const tableItems="cr_podcast_playlist_items_v5";
Deno.test("Phase 3.158 production Listener Studio reads the v5 episode-playlist parent and membership tables",()=>{
 assert(source.includes('supabase.from("'+tableHeader+'").select("id,name,description,is_public,created_at,updated_at")'));
 assert(source.includes('supabase.from("'+tableItems+'").select("episode_id,position,added_at")'));
 assert(!source.includes('supabase.from("podcast_playlists")'));
});
Deno.test("Phase 3.158 maps create, metadata update, delete, add, remove and reorder to the deployed v5 pair",()=>{
 assert(source.includes('supabase.from("'+tableHeader+'").insert({user_id:user.id,name,description:description||null,is_public:false})'));
 assert(source.includes('supabase.from("'+tableHeader+'").update({name:nameInput.value.trim(),description:descInput.value.trim()||null,is_public:publicInput.checked'));
 assert(source.includes('supabase.from("'+tableHeader+'").delete().eq("id",playlist.id).eq("user_id",user.id)'));
 assert(source.includes('supabase.from("'+tableItems+'").upsert({playlist_id:select.value,episode_id:ep.id,position},{onConflict:"playlist_id,episode_id"})'));
 assert(source.includes('supabase.from("'+tableItems+'").delete().eq("playlist_id",playlist.id).eq("episode_id",ep.id)'));
 assert(source.includes('async function persistPlaylistOrder(playlistId,items)'));
 assert(source.includes('supabase.from("'+tableItems+'").upsert({playlist_id:playlistId,episode_id:items[index].episode_id,position:index+1},{onConflict:"playlist_id,episode_id"})'));
});
Deno.test("Phase 3.158 identifies reorder as sequential PostgREST writes rather than one transaction",()=>{
 const start=source.indexOf("async function persistPlaylistOrder(playlistId,items)");
 assert(start>=0);
 const body=source.slice(start,source.indexOf("\n  }",start));
 assert(body.includes("for(let index=0;index<items.length;index++)"));
 assert(body.includes("await supabase.from(\""+tableItems+"\").upsert"));
 assert(!body.includes("rpc("));
});
Deno.test("Phase 3.158 existing direct writer scopes parent update and delete to the signed-in owner",()=>{
 assert(source.includes('.eq("id",playlist.id).eq("user_id",user.id)'));
 assert(source.includes('.eq("user_id",user.id).order("updated_at"'));
});
