import { sb } from "./client.js";

(() => {
"use strict";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const logo="https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png";
let user=null,episodes=[],history=[],favorites=[],saved=[],playlists=[],category="All",search="";
const audio=$("#cr-library-audio");
const status=msg=>$("#cr-library-status").textContent=msg;
const titleCase=s=>String(s||"").replace(/\b\w/g,c=>c.toUpperCase());
const fmtTime=n=>{n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+":"+String(n%60).padStart(2,"0")};
const episodeArt=e=>e.artwork_url||e.thumbnail_url||e.podcasts?.artwork_url||logo;
const showName=e=>e.podcasts?.title||"CrowRules Podcasting";
const progress=e=>e.duration_seconds>0?Math.min(100,Math.max(0,Number(e.position_seconds||0)/Number(e.duration_seconds)*100)):0;
function empty(msg){return '<div class="cr-library-empty">'+esc(msg)+'</div>'}
function card(e,{resume=false,showActions=true}={}){
 const art=episodeArt(e),pct=resume?progress(e):0,canPlay=!!e.audio_url;
 const playLabel=resume?"Resume":"Play";
 return '<article class="cr-media-card" data-episode="'+esc(e.id)+'"><div class="cr-media-art" ><img src="'+esc(art)+'" alt="" loading="lazy"><span class="cr-media-type">'+(e.is_explicit?"Explicit · ":"")+esc(e.podcasts?.category||"Podcast")+'</span></div><div class="cr-media-body"><h3>'+esc(e.title||"Untitled episode")+'</h3><p>'+esc(showName(e))+'</p>'+(resume?'<div class="cr-progress"><span style="width:'+pct+'%"></span></div>':'')+'<div class="cr-media-actions">'+(canPlay?'<button data-action="play" data-id="'+esc(e.id)+'">'+playLabel+'</button>':'<button class="secondary" data-action="details" data-id="'+esc(e.id)+'">Episode details</button>')+(showActions?'<button class="secondary" data-action="save" data-id="'+esc(e.id)+'">♡ Save</button>':'')+(e.podcast_id?'<button class="icon-only" title="Favorite show" aria-label="Favorite show" data-action="favorite-show" data-id="'+esc(e.podcast_id)+'">★</button>':'')+'<button class="icon-only" title="Add to playlist" aria-label="Add to playlist" data-action="playlist" data-id="'+esc(e.id)+'">＋</button></div></div></article>';
}
function showCard(show){
 const id=show.id||show.podcast_id,p=show.podcasts||show;
 const art=p.artwork_url||logo;
 return '<article class="cr-media-card"><div class="cr-media-art" ><img src="'+esc(art)+'" alt="" loading="lazy"><span class="cr-media-type">SHOW</span></div><div class="cr-media-body"><h3>'+esc(p.title||"Podcast")+'</h3><p>'+esc(p.category||"Independent podcast")+'</p><div class="cr-media-actions"><button data-action="show-play" data-id="'+esc(id)+'">Latest episode</button><button class="icon-only" data-action="unfavorite" data-id="'+esc(id)+'" aria-label="Remove favorite">★</button></div></div></article>';
}
function renderRail(id,items,msg,opts={}){
 const el=$("#"+id);el.innerHTML=items.length?items.map(x=>opts.show?showCard(x):card(x,opts)).join(""):empty(msg);
}
function render(){
 const favShows=favorites.map(x=>x.podcasts).filter(Boolean);
 const savedEpisodes=saved.map(x=>x.podcast_episodes).filter(Boolean);
 const incomplete=history.filter(x=>!x.completed&&Number(x.position_seconds)>10&&x.audio_url).sort((a,b)=>new Date(b.last_played_at)-new Date(a.last_played_at)).map(x=>({...x,id:x.episode_key,title:x.episode_title}));
 const recent=history.filter(x=>x.audio_url).sort((a,b)=>new Date(b.last_played_at)-new Date(a.last_played_at)).map(x=>({...x,id:x.episode_key,title:x.episode_title}));
 const allEpisodes=episodes.filter(e=>{
  const hay=[e.title,e.description,e.podcasts?.title,e.podcasts?.category,(e.tags||[]).join(" ")].join(" ").toLowerCase();
  return (!search||hay.includes(search))&&(category==="All"||e.podcasts?.category===category);
 });
 const favIds=new Set(favorites.map(x=>x.podcast_id));
 const listenedShows=new Set(history.map(x=>x.podcast_id).filter(Boolean));
 const categoryScores={};
 history.forEach(x=>{const ep=episodes.find(e=>e.id===x.episode_key);const cat=ep?.podcasts?.category;if(cat)categoryScores[cat]=(categoryScores[cat]||0)+1});
 favShows.forEach(x=>{if(x.category)categoryScores[x.category]=(categoryScores[x.category]||0)+3});
 const recs=[...allEpisodes].sort((a,b)=>{
  const score=e=>(favIds.has(e.podcast_id)?8:0)+(listenedShows.has(e.podcast_id)?4:0)+(categoryScores[e.podcasts?.category]||0);
  return score(b)-score(a)||new Date(b.published_at||0)-new Date(a.published_at||0);
 }).slice(0,18);
 renderRail("cr-my-podcasts",favShows,"Sign in and favorite shows to build your personal collection.",{show:true});
 renderRail("cr-continue",incomplete,"Your unfinished episodes will appear here as you listen while signed in.",{resume:true});
 renderRail("cr-favorites",savedEpisodes,"Save episodes you want to keep close. They'll be waiting here next time.",{});
 renderRail("cr-recent",recent.slice(0,16),"Your listening history will appear here after you play an episode.",{});
 renderRail("cr-recommendations",recs,"New episodes will appear here as creators publish them.",{});
 const categories=["All",...new Set(episodes.map(e=>e.podcasts?.category).filter(Boolean))].sort((a,b)=>a==="All"?-1:a.localeCompare(b));
 $("#cr-categories").innerHTML=categories.map(c=>'<button type="button" data-category="'+esc(c)+'" aria-pressed="'+(category===c)+'">'+esc(c)+'</button>').join("");
 $("#cr-playlists").innerHTML=playlists.length?playlists.map(p=>{
  const items=(p.podcast_playlist_items||[]).sort((a,b)=>a.position-b.position);
  return '<article class="cr-playlist-card"><h3>'+esc(p.name)+'</h3><p>'+items.length+' '+(items.length===1?"episode":"episodes")+' · '+(p.is_public?"Public":"Private")+'</p><div class="cr-playlist-tracks">'+(items.length?items.slice(0,6).map(i=>'<div class="cr-playlist-track"><span>'+esc(i.podcast_episodes?.title||"Episode")+'</span>'+(i.podcast_episodes?.audio_url?'<button data-action="play" data-id="'+esc(i.episode_id)+'">Play</button>':'')+'</div>').join(""):'<span class="muted">Add episodes from any shelf.</span>')+'</div></article>';
 }).join(""):empty("Create a playlist to organize the episodes you love.");
 $("#cr-library-user").textContent=user?"Signed in as "+(user.email||"CrowRules member")+" · Your library syncs with your account":"Discover is open. Sign in to sync your personal library across devices.";
 $(".cr-library-account").textContent=user?"My account":"Sign in";
 $(".cr-library-account").href=user?"./account.html":"./login.html";
}
async function load(){
 history=[];favorites=[];saved=[];playlists=[];
 status("Loading the latest episodes…");
 const {data:catalog,error}=await sb.from("podcast_episodes").select("id,title,slug,description,podcast_id,audio_url,video_url,thumbnail_url,artwork_url,duration_seconds,published_at,tags,is_explicit,podcasts(id,title,slug,category,artwork_url)").eq("status","published").eq("is_active",true).order("published_at",{ascending:false}).limit(100);
 if(error){console.error("[Library] catalog",error);episodes=[];render();status("We couldn't load the episode catalog. Please refresh and try again.");return}
 episodes=catalog||[];
 if(user){
  const [h,f,s,p]=await Promise.all([
   sb.from("podcast_listening_state").select("id,episode_key,episode_title,audio_url,podcast_id,position_seconds,duration_seconds,completed,last_played_at,podcasts(title,category)").eq("user_id",user.id).order("last_played_at",{ascending:false}).limit(60),
   sb.from("podcast_member_favorites").select("podcast_id,created_at,podcasts(id,title,category,artwork_url)").eq("user_id",user.id),
   sb.from("podcast_user_saved_episodes").select("episode_id,created_at,podcast_episodes(id,title,slug,audio_url,artwork_url,thumbnail_url,duration_seconds,podcast_id,podcasts(id,title,category,artwork_url))").eq("user_id",user.id).order("created_at",{ascending:false}).limit(60),
   sb.from("podcast_playlists").select("id,name,description,is_public,created_at,updated_at,podcast_playlist_items(id,episode_id,position,podcast_episodes(id,title,audio_url,artwork_url,thumbnail_url,podcast_id,podcasts(id,title,category,artwork_url)))").eq("user_id",user.id).order("updated_at",{ascending:false})
  ]);
  for(const [n,r] of Object.entries({history:h,favorites:f,saved:s,playlists:p}))if(r.error)console.warn("[Library] "+n,r.error.message);
  history=h.data||[];favorites=f.data||[];saved=s.data||[];playlists=p.data||[];
 }
 render();
 status(episodes.length+" published episodes ready to explore"+(user?" · Personal library synced":" · Sign in to sync your library"));
}
function play(e,resume=0){
 if(!e?.audio_url){status("This episode does not have a direct audio file. Open its episode page for more details.");return}
 audio.src=e.audio_url;
 $("#cr-player-title").textContent=e.title||"Podcast episode";
 $("#cr-player-show").textContent=showName(e);
 $("#cr-player-art").src=episodeArt(e);
 $("#cr-library-player").classList.add("active");
 if(resume>0)audio.addEventListener("loadedmetadata",()=>{try{audio.currentTime=Math.min(resume,audio.duration||resume)}catch{}},{once:true});
 audio.play().catch(()=>status("Your episode is ready. Press Play in the player to begin."));
}
async function saveEpisode(id){
 if(!user){status("Sign in to save episodes to your library.");return}
 const exists=saved.some(x=>x.episode_id===id);
 const result=exists?await sb.from("podcast_user_saved_episodes").delete().eq("user_id",user.id).eq("episode_id",id):await sb.from("podcast_user_saved_episodes").upsert({user_id:user.id,episode_id:id},{onConflict:"user_id,episode_id"});
 if(result.error){status("Could not update saved episodes: "+result.error.message);return}
 await load();
}
async function favoriteShow(id,remove=false){
 if(!user){status("Sign in to manage your favorite shows.");return}
 const result=remove?await sb.from("podcast_member_favorites").delete().eq("user_id",user.id).eq("podcast_id",id):await sb.from("podcast_member_favorites").upsert({user_id:user.id,podcast_id:id},{onConflict:"user_id,podcast_id"});
 if(result.error){status("Could not update favorites: "+result.error.message);return}
 await load();
}
async function createPlaylist(){
 if(!user){status("Sign in to create playlists.");return}
 const name=prompt("Name your playlist");if(!name?.trim())return;
 const {error}=await sb.from("podcast_playlists").insert({user_id:user.id,name:name.trim().slice(0,80),description:"",is_public:false});
 if(error){status("Playlist could not be created: "+error.message);return}
 await load();
}
async function addToPlaylist(id){
 if(!user){status("Sign in to add episodes to playlists.");return}
 if(!playlists.length){await createPlaylist();if(!playlists.length)return}
 const options=playlists.map((p,i)=>(i+1)+". "+p.name).join("\n");
 const choice=Number(prompt("Choose a playlist:\n"+options));
 const p=playlists[choice-1];if(!p)return;
 const {error}=await sb.from("podcast_playlist_items").upsert({playlist_id:p.id,episode_id:id,position:(p.podcast_playlist_items||[]).length},{onConflict:"playlist_id,episode_id"});
 if(error){status("Could not add episode: "+error.message);return}
 await load();
}
function handleClick(ev){
 const categoryButton=ev.target.closest("[data-category]");
 if(categoryButton){category=categoryButton.dataset.category;render();return}
 const b=ev.target.closest("[data-action]");if(!b)return;
 const id=b.dataset.id,action=b.dataset.action;
 if(action==="play"){const ep=episodes.find(x=>x.id===id)||saved.find(x=>x.episode_id===id)?.podcast_episodes||playlists.flatMap(p=>p.podcast_playlist_items||[]).find(x=>x.episode_id===id)?.podcast_episodes;if(ep)play(ep);else{const row=history.find(x=>x.episode_key===id);if(row)play({id,title:row.episode_title,audio_url:row.audio_url,podcasts:row.podcasts},Number(row.position_seconds||0))}}
 if(action==="details"){location.href="./episode.html?slug="+encodeURIComponent(episodes.find(x=>x.id===id)?.slug||id)}
 if(action==="save")saveEpisode(id);
 if(action==="playlist")addToPlaylist(id);
 if(action==="unfavorite")favoriteShow(id,true);
 if(action==="favorite-show")favoriteShow(id,false);
 if(action==="show-play"){const ep=episodes.find(x=>x.podcast_id===id&&x.audio_url);if(ep)play(ep);else status("No playable audio episode is currently available for this show.")}
}
document.addEventListener("click",handleClick);
$("#cr-create-playlist").addEventListener("click",createPlaylist);
$("#cr-library-search").addEventListener("input",e=>{search=e.target.value.trim().toLowerCase();render()});
$("#cr-player-close").addEventListener("click",()=>$("#cr-library-player").classList.remove("active"));
(async()=>{const {data,error}=await sb.auth.getUser();if(error)console.warn("[Library] auth",error.message);user=data?.user||null;await load();sb.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;load()})})();
})();