import { sb } from "./client.js";

(() => {
"use strict";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const logo="https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png";
let user=null,episodes=[],history=[],favorites=[],saved=[],playlists=[],category="All",search="";
const audio=$("#cr-library-audio");
const status=msg=>$("#cr-library-status").textContent=msg;
const fmtTime=n=>{n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+":"+String(n%60).padStart(2,"0")};
const duration=n=>{n=Number(n)||0;if(!n)return "";const h=Math.floor(n/3600),m=Math.floor(n%3600/60);return h?h+" hr "+m+" min":m+" min"};
const dateLabel=d=>d?new Date(d).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):"";
const episodeArt=e=>e.artwork_url||e.thumbnail_url||e.podcasts?.artwork_url||logo;
const showName=e=>e.podcasts?.title||"CrowRules Podcasting";
const progress=e=>e.duration_seconds>0?Math.min(100,Math.max(0,Number(e.position_seconds||0)/Number(e.duration_seconds)*100)):0;
const followed=id=>favorites.some(x=>x.podcast_id===id);
function empty(msg){return '<div class="cr-library-empty">'+esc(msg)+'</div>'}
function card(e,{resume=false,showActions=true}={}){
 const art=episodeArt(e),pct=resume?progress(e):0,canPlay=!!e.audio_url;
 const meta=[e.season_number!=null?"Season "+e.season_number:"",e.episode_number!=null?"Episode "+e.episode_number:"",duration(e.duration_seconds),dateLabel(e.published_at)].filter(Boolean).join(" · ");
 const desc=e.description||e.show_notes||"";
 return '<article class="cr-media-card" data-episode="'+esc(e.id)+'"><div class="cr-media-art"><img src="'+esc(art)+'" alt="" loading="lazy"><span class="cr-media-type">'+(e.is_explicit?"Explicit · ":"")+esc(e.podcasts?.category||"Podcast")+'</span></div><div class="cr-media-body"><h3>'+esc(e.title||"Untitled episode")+'</h3><p>'+esc(showName(e))+'</p>'+(meta?'<div class="cr-episode-meta">'+esc(meta)+'</div>':'')+(desc?'<p class="cr-episode-excerpt">'+esc(desc)+'</p>':'')+(resume?'<div class="cr-progress" role="progressbar" aria-label="Listening progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(pct)+'"><span style="width:'+pct+'%"></span></div>':'')+'<div class="cr-media-actions">'+(canPlay?'<button data-action="play" data-resume="'+(resume?"true":"false")+'" data-id="'+esc(e.id)+'">'+(resume?"Resume":"Play")+'</button>':'')+'<button class="secondary" data-action="details" data-id="'+esc(e.id)+'">Details</button>'+(showActions?'<button class="secondary" data-action="save" data-id="'+esc(e.id)+'">'+(saved.some(x=>x.episode_id===e.id)?"♥ Saved":"♡ Save")+'</button>':'')+(e.podcast_id?'<button class="secondary" data-action="follow-show" data-id="'+esc(e.podcast_id)+'">'+(followed(e.podcast_id)?"Following ✓":"＋ Follow")+'</button>':'')+'<button class="icon-only" title="Add to playlist" aria-label="Add to playlist" data-action="playlist" data-id="'+esc(e.id)+'">＋</button></div></div></article>';
}
function showCard(show){
 const id=show.id||show.podcast_id,p=show.podcasts||show;
 const art=p.artwork_url||logo;
 return '<article class="cr-media-card"><div class="cr-media-art"><img src="'+esc(art)+'" alt="" loading="lazy"><span class="cr-media-type">FOLLOWING</span></div><div class="cr-media-body"><h3>'+esc(p.title||"Podcast")+'</h3><p>'+esc(p.category||"Independent podcast")+'</p>'+(p.description?'<p class="cr-episode-excerpt">'+esc(p.description)+'</p>':'')+'<div class="cr-media-actions"><button data-action="show-play" data-id="'+esc(id)+'">Latest episode</button><button class="secondary" data-action="unfollow-show" data-id="'+esc(id)+'">Unfollow</button></div></div></article>';
}
function renderRail(id,items,msg,opts={}){
 const el=$("#"+id);el.innerHTML=items.length?items.map(x=>opts.show?showCard(x):card(x,opts)).join(""):empty(msg);
}
function renderPlaylists(){
 $("#cr-playlists").innerHTML=playlists.length?playlists.map(p=>{
  const items=(p.podcast_playlist_items||[]).sort((a,b)=>a.position-b.position);
  return '<article class="cr-playlist-card" data-playlist="'+esc(p.id)+'"><div class="cr-playlist-heading"><div><h3>'+esc(p.name)+'</h3><p>'+items.length+' '+(items.length===1?"episode":"episodes")+' · '+(p.is_public?"Public":"Private")+'</p>'+(p.description?'<p class="cr-playlist-description">'+esc(p.description)+'</p>':'')+'</div><div class="cr-playlist-tools"><button data-action="edit-playlist" data-id="'+esc(p.id)+'">Edit</button><button data-action="delete-playlist" data-id="'+esc(p.id)+'">Delete</button></div></div><div class="cr-playlist-tracks">'+(items.length?items.map((i,index)=>'<div class="cr-playlist-track"><span>'+esc(i.podcast_episodes?.title||"Episode")+'</span><div class="cr-track-tools">'+(i.podcast_episodes?.audio_url?'<button data-action="play" data-id="'+esc(i.episode_id)+'">Play</button>':'')+'<button data-action="move-track" data-id="'+esc(i.id)+'" data-playlist="'+esc(p.id)+'" data-direction="-1" '+(index===0?"disabled":"")+' aria-label="Move up">↑</button><button data-action="move-track" data-id="'+esc(i.id)+'" data-playlist="'+esc(p.id)+'" data-direction="1" '+(index===items.length-1?"disabled":"")+' aria-label="Move down">↓</button><button data-action="remove-track" data-id="'+esc(i.id)+'" data-playlist="'+esc(p.id)+'" aria-label="Remove episode">×</button></div></div>').join(""):'<span class="muted">Add episodes from any shelf.</span>')+'</div></article>';
 }).join(""):empty("Create a playlist to organize the episodes you love.");
}
function render(){
 const favShows=favorites.map(x=>x.podcasts).filter(Boolean);
 const savedEpisodes=saved.map(x=>x.podcast_episodes).filter(Boolean);
 const incomplete=history.filter(x=>!x.completed&&Number(x.position_seconds)>10&&x.audio_url).sort((a,b)=>new Date(b.last_played_at)-new Date(a.last_played_at)).map(x=>({...x,id:x.episode_key,title:x.episode_title}));
 const recent=history.filter(x=>x.audio_url).sort((a,b)=>new Date(b.last_played_at)-new Date(a.last_played_at)).map(x=>({...x,id:x.episode_key,title:x.episode_title}));
 const allEpisodes=episodes.filter(e=>{
  const hay=[e.title,e.description,e.show_notes,e.podcasts?.title,e.podcasts?.category,(e.tags||[]).join(" ")].join(" ").toLowerCase();
  return (!search||hay.includes(search))&&(category==="All"||e.podcasts?.category===category);
 });
 const followedIds=new Set(favorites.map(x=>x.podcast_id));
 const listenedShows=new Set(history.map(x=>x.podcast_id).filter(Boolean));
 const categoryScores={},tagScores={};
 history.forEach(x=>{const ep=episodes.find(e=>e.id===x.episode_key);const cat=ep?.podcasts?.category;if(cat)categoryScores[cat]=(categoryScores[cat]||0)+Math.min(5,1+(Number(x.position_seconds)||0)/900);(ep?.tags||[]).forEach(t=>tagScores[String(t).toLowerCase()]=(tagScores[String(t).toLowerCase()]||0)+1)});
 favShows.forEach(x=>{if(x.category)categoryScores[x.category]=(categoryScores[x.category]||0)+5});
 const now=Date.now();
 const recs=[...allEpisodes].sort((a,b)=>{
  const score=e=>{
   const age=Math.max(0,(now-new Date(e.published_at||e.created_at||now).getTime())/86400000);
   const recency=12*Math.exp(-age/35), popularity=Math.log1p(Number(e.play_count||e.total_plays||0))*1.5;
   const tag=(e.tags||[]).reduce((n,t)=>n+(tagScores[String(t).toLowerCase()]||0)*1.2,0);
   return (followedIds.has(e.podcast_id)?14:0)+(listenedShows.has(e.podcast_id)?5:0)+(categoryScores[e.podcasts?.category]||0)+tag+recency+popularity+(e.is_featured?3:0)+(e.audio_url?1:0);
  };
  return score(b)-score(a)||new Date(b.published_at||0)-new Date(a.published_at||0);
 }).slice(0,18);
 renderRail("cr-my-podcasts",favShows,"Follow shows to build your personal collection.",{show:true});
 renderRail("cr-continue",incomplete,"Your unfinished episodes will appear here as you listen while signed in.",{resume:true});
 renderRail("cr-favorites",savedEpisodes,"Save episodes you want to keep close. They'll be waiting here next time.",{});
 renderRail("cr-recent",recent.slice(0,16),"Your listening history will appear here after you play an episode.",{});
 renderRail("cr-recommendations",recs,"New episodes will appear here as creators publish them.",{});
 const categories=["All",...new Set(episodes.map(e=>e.podcasts?.category).filter(Boolean))].sort((a,b)=>a==="All"?-1:a.localeCompare(b));
 $("#cr-categories").innerHTML=categories.map(c=>'<button type="button" data-category="'+esc(c)+'" aria-pressed="'+(category===c)+'">'+esc(c)+'</button>').join("");
 renderPlaylists();
 $("#cr-library-user").textContent=user?"Signed in as "+(user.email||"CrowRules member")+" · Your library syncs with your account":"Discover is open. Sign in to sync your personal library across devices.";
 $(".cr-library-account").textContent=user?"My account":"Sign in";
 $(".cr-library-account").href=user?"./account.html":"./login.html";
}
async function load(){
 history=[];favorites=[];saved=[];playlists=[];
 status("Loading the latest episodes…");
 const fields="id,title,slug,description,show_notes,podcast_id,audio_url,video_url,thumbnail_url,artwork_url,duration_seconds,episode_number,season_number,published_at,created_at,tags,is_explicit,play_count,total_plays,is_featured,chapters,podcasts(id,title,slug,category,artwork_url,description,author_name)";
 const {data:catalog,error}=await sb.from("podcast_episodes").select(fields).eq("status","published").eq("is_active",true).order("published_at",{ascending:false}).limit(150);
 if(error){console.error("[Library] catalog",error);episodes=[];render();status("We couldn't load the episode catalog. Please refresh and try again.");return}
 episodes=catalog||[];
 if(user){
  const [h,f,s,p]=await Promise.all([
   sb.from("podcast_listening_state").select("id,episode_key,episode_title,audio_url,podcast_id,position_seconds,duration_seconds,completed,last_played_at,podcasts(title,category)").eq("user_id",user.id).order("last_played_at",{ascending:false}).limit(60),
   sb.from("podcast_member_favorites").select("podcast_id,created_at,podcasts(id,title,slug,category,artwork_url,description)").eq("user_id",user.id),
   sb.from("podcast_user_saved_episodes").select("episode_id,created_at,podcast_episodes(id,title,slug,description,show_notes,audio_url,artwork_url,thumbnail_url,duration_seconds,episode_number,season_number,published_at,tags,is_explicit,play_count,chapters,podcast_id,podcasts(id,title,category,artwork_url))").eq("user_id",user.id).order("created_at",{ascending:false}).limit(60),
   sb.from("podcast_playlists").select("id,name,description,is_public,created_at,updated_at,podcast_playlist_items(id,episode_id,position,podcast_episodes(id,title,slug,audio_url,artwork_url,thumbnail_url,duration_seconds,podcast_id,podcasts(id,title,category,artwork_url)))").eq("user_id",user.id).order("updated_at",{ascending:false})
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
function getEpisode(id){return episodes.find(x=>x.id===id)||saved.find(x=>x.episode_id===id)?.podcast_episodes||playlists.flatMap(p=>p.podcast_playlist_items||[]).find(x=>x.episode_id===id)?.podcast_episodes}
function showDetails(id){
 const e=getEpisode(id);if(!e)return;
 let dialog=$("#cr-episode-dialog");
 if(!dialog){dialog=document.createElement("dialog");dialog.id="cr-episode-dialog";dialog.className="cr-episode-dialog";document.body.append(dialog)}
 const chapters=Array.isArray(e.chapters)?e.chapters:[];
 dialog.innerHTML='<div class="cr-dialog-head"><span>EPISODE DETAILS</span><button type="button" data-dialog-close aria-label="Close">×</button></div><div class="cr-dialog-content"><img src="'+esc(episodeArt(e))+'" alt=""><div><h2>'+esc(e.title)+'</h2><p class="cr-dialog-show">'+esc(showName(e))+'</p><p class="cr-episode-meta">'+esc([e.podcasts?.category,e.season_number!=null?"Season "+e.season_number:"",e.episode_number!=null?"Episode "+e.episode_number:"",duration(e.duration_seconds),dateLabel(e.published_at),e.is_explicit?"Explicit":""].filter(Boolean).join(" · "))+'</p><p>'+esc(e.description||"No episode description has been provided.")+'</p>'+(e.show_notes?'<h3>Show notes</h3><p>'+esc(e.show_notes)+'</p>':'')+(chapters.length?'<h3>Chapters</h3><ol>'+chapters.map(c=>'<li><span>'+esc(c.title||c.name||"Chapter")+'</span><small>'+esc(fmtTime(c.start_time||c.start||c.time||0))+'</small></li>').join("")+'</ol>':'')+'<div class="cr-media-actions">'+(e.audio_url?'<button data-action="play" data-id="'+esc(e.id)+'">Play episode</button>':'')+'<a class="cr-library-secondary" href="./episode.html?slug='+encodeURIComponent(e.slug||e.id)+'">Open episode page</a></div></div></div>';
 dialog.showModal();
}
async function saveEpisode(id){
 if(!user){status("Sign in to save episodes to your library.");return}
 const exists=saved.some(x=>x.episode_id===id);
 const result=exists?await sb.from("podcast_user_saved_episodes").delete().eq("user_id",user.id).eq("episode_id",id):await sb.from("podcast_user_saved_episodes").upsert({user_id:user.id,episode_id:id},{onConflict:"user_id,episode_id"});
 if(result.error){status("Could not update saved episodes: "+result.error.message);return}
 await load();
}
async function favoriteShow(id,remove=false){
 if(!user){status("Sign in to follow shows.");return}
 const result=remove?await sb.from("podcast_member_favorites").delete().eq("user_id",user.id).eq("podcast_id",id):await sb.from("podcast_member_favorites").upsert({user_id:user.id,podcast_id:id},{onConflict:"user_id,podcast_id"});
 if(result.error){status("Could not update followed shows: "+result.error.message);return}
 await load();
}
async function createPlaylist(){
 if(!user){status("Sign in to create playlists.");return}
 const name=prompt("Name your playlist");if(!name?.trim())return;
 const description=prompt("Add a short description (optional):")||"";
 const {error}=await sb.from("podcast_playlists").insert({user_id:user.id,name:name.trim().slice(0,80),description:description.trim().slice(0,300),is_public:false});
 if(error){status("Playlist could not be created: "+error.message);return}
 await load();
}
async function editPlaylist(id){
 const p=playlists.find(x=>x.id===id);if(!p)return;
 const name=prompt("Playlist name:",p.name);if(name===null||!name.trim())return;
 const description=prompt("Playlist description:",p.description||"");if(description===null)return;
 const visibility=confirm("Make this playlist public? Choose Cancel to keep it private.");
 const {error}=await sb.from("podcast_playlists").update({name:name.trim().slice(0,80),description:description.trim().slice(0,300),is_public:visibility,updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",user.id);
 if(error){status("Playlist could not be updated: "+error.message);return}
 await load();
}
async function deletePlaylist(id){
 if(!user||!confirm("Delete this playlist and its episode list? The episodes themselves will not be deleted."))return;
 const {error}=await sb.from("podcast_playlists").delete().eq("id",id).eq("user_id",user.id);
 if(error){status("Playlist could not be deleted: "+error.message);return}
 await load();
}
async function moveTrack(itemId,playlistId,direction){
 const p=playlists.find(x=>x.id===playlistId);if(!p)return;
 const items=[...(p.podcast_playlist_items||[])].sort((a,b)=>a.position-b.position);
 const index=items.findIndex(x=>x.id===itemId),target=index+direction;
 if(index<0||target<0||target>=items.length)return;
 [items[index],items[target]]=[items[target],items[index]];
 for(let i=0;i<items.length;i++){
  const {error}=await sb.from("podcast_playlist_items").update({position:i}).eq("id",items[i].id);
  if(error){status("Playlist order could not be saved: "+error.message);return}
 }
 await load();
}
async function removeTrack(itemId){
 const {error}=await sb.from("podcast_playlist_items").delete().eq("id",itemId);
 if(error){status("Episode could not be removed: "+error.message);return}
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
 if(ev.target.closest("[data-dialog-close]")){$("#cr-episode-dialog")?.close();return}
 const categoryButton=ev.target.closest("[data-category]");
 if(categoryButton){category=categoryButton.dataset.category;render();return}
 const b=ev.target.closest("[data-action]");if(!b)return;
 const id=b.dataset.id,action=b.dataset.action;
 if(action==="play"){const row=history.find(x=>x.episode_key===id||x.id===id);const ep=getEpisode(id);if(ep)play(ep,b.dataset.resume==="true"?Number(row?.position_seconds||0):0);else if(row)play({id,title:row.episode_title,audio_url:row.audio_url,podcasts:row.podcasts},Number(row.position_seconds||0))}
 if(action==="details")showDetails(id);
 if(action==="save")saveEpisode(id);
 if(action==="playlist")addToPlaylist(id);
 if(action==="unfollow-show"||action==="follow-show"){favoriteShow(id,action==="unfollow-show"||followed(id))}
 if(action==="edit-playlist")editPlaylist(id);
 if(action==="delete-playlist")deletePlaylist(id);
 if(action==="move-track")moveTrack(id,b.dataset.playlist,Number(b.dataset.direction));
 if(action==="remove-track")removeTrack(id);
 if(action==="show-play"){const ep=episodes.filter(x=>x.podcast_id===id&&x.audio_url).sort((a,b)=>new Date(b.published_at||0)-new Date(a.published_at||0))[0];if(ep)play(ep);else status("No playable audio episode is currently available for this show.")}
}
document.addEventListener("error",ev=>{const img=ev.target;if(!(img instanceof HTMLImageElement)||!img.closest(".cr-media-art")||img.dataset.crFallback)return;img.dataset.crFallback="1";img.src=logo},true);
document.addEventListener("click",handleClick);
$("#cr-create-playlist").addEventListener("click",createPlaylist);
$("#cr-library-search").addEventListener("input",e=>{search=e.target.value.trim().toLowerCase();render()});
$("#cr-player-close").addEventListener("click",()=>$("#cr-library-player").classList.remove("active"));
(async()=>{const {data,error}=await sb.auth.getUser();if(error)console.warn("[Library] auth",error.message);user=data?.user||null;await load();sb.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;load()})})();
})();