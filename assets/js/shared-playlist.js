import { sb } from "./client.js";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const id=new URLSearchParams(location.search).get("id"),audio=$("#cr-shared-audio");
const status=m=>$("#cr-shared-status").textContent=m;
(async()=>{
 if(!id){status("This playlist link is missing its ID.");return}
 const {data:auth}=await sb.auth.getUser();
 const {data:p,error}=await sb.from("podcast_playlists").select("id,name,description,is_public,user_id,updated_at").eq("id",id).maybeSingle();
 if(error||!p){status("This playlist is private, unavailable, or the link is incorrect.");return}
 if(!p.is_public&&p.user_id!==auth?.user?.id){
  const {data:membership}=await sb.from("podcast_playlist_collaborators").select("id,role").eq("playlist_id",id).eq("user_id",auth?.user?.id||"00000000-0000-0000-0000-000000000000").maybeSingle();
  if(!membership){status("This playlist is private. Ask its owner to invite your CrowRules handle.");return}
 }
 $("#cr-shared-title").textContent=p.name;
 $("#cr-shared-description").textContent=p.description||"A playlist shared by a CrowRules member.";
 const {data:items,error:itemError}=await sb.from("podcast_playlist_items").select("id,episode_id,position,podcast_episodes(id,title,description,audio_url,artwork_url,thumbnail_url,duration_seconds,published_at,podcast_id,podcasts(title,category))").eq("playlist_id",id).order("position");
 if(itemError){status("Could not load playlist tracks: "+itemError.message);return}
 const rows=items||[];
 $("#cr-shared-tracks").innerHTML=rows.length?rows.map((x,i)=>{const e=x.podcast_episodes||{};return '<article class="cr-shared-track"><img src="'+esc(e.artwork_url||e.thumbnail_url||"https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png")+'" alt=""><div><small>TRACK '+(i+1)+'</small><h3>'+esc(e.title||"Podcast episode")+'</h3><p>'+esc(e.podcasts?.title||"CrowRules Podcasting")+' · '+esc(e.description||"")+'</p></div>'+(e.audio_url?'<button data-play="'+esc(e.id)+'">Play</button>':'<span>Details</span>')+'</article>'}).join(""):'<div class="cr-library-empty">This playlist doesn't have any episodes yet.</div>';
 status(rows.length+" episodes · "+(p.is_public?"Public playlist":"Private collaborative playlist"));
 $("#cr-shared-tracks").addEventListener("click",ev=>{const b=ev.target.closest("[data-play]");if(!b)return;const e=rows.find(x=>x.episode_id===b.dataset.play)?.podcast_episodes;if(!e?.audio_url)return;audio.src=e.audio_url;$("#cr-shared-now").textContent=e.title;$("#cr-shared-art").src=e.artwork_url||e.thumbnail_url||$("#cr-shared-art").src;audio.play().catch(()=>status("Press Play in the player to begin."))});
})();
