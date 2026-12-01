import { sb } from "./client.js";

(() => {
  "use strict";
  const QUEUE_KEY = "cr-listening-v1";
  const $ = (s, r = document) => r.querySelector(s);
  const clean = s => String(s || "").replace(/\s+/g, " ").trim();
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let user = null, audio = null, panel = null, episodeCache = new Map(), saving = false, lastProgressAt = 0;
  let cloud = { queue: [], history: [], playlists: [], favorites: [], saved: [], recommendations: [] };

  function localQueue() {
    try { const v = JSON.parse(localStorage.getItem(QUEUE_KEY) || "{}"); return Array.isArray(v.queue) ? v.queue : []; }
    catch { return []; }
  }
  function writeLocalQueue(queue) {
    try {
      const old = JSON.parse(localStorage.getItem(QUEUE_KEY) || "{}");
      old.queue = queue; old.index = Math.min(Number(old.index || 0), queue.length - 1); if (!queue.length) old.index = -1;
      localStorage.setItem(QUEUE_KEY, JSON.stringify(old));
      window.dispatchEvent(new StorageEvent("storage", { key: QUEUE_KEY }));
    } catch {}
  }
  function currentTrack() {
    const root = audio?.closest(".player") || document;
    const src = audio?.currentSrc || audio?.src || "";
    if (!src) return null;
    return {
      src,
      title: clean($(".player-meta b", root)?.textContent) || document.title || "Podcast episode",
      artist: clean($(".player-meta small", root)?.textContent) || "CrowRules Podcasting",
      artwork: $(".player-meta img", root)?.src || "https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png",
      duration: Number.isFinite(audio.duration) ? audio.duration : null,
      position: Number(audio.currentTime || 0)
    };
  }
  async function lookupEpisode(track) {
    if (!track?.src) return null;
    if (episodeCache.has(track.src)) return episodeCache.get(track.src);
    let q = sb.from("podcast_episodes").select("id,podcast_id,title,audio_url,artwork_url,thumbnail_url,duration_seconds,tags,published_at,podcasts(id,title,category,artwork_url)").eq("audio_url", track.src).maybeSingle();
    let { data, error } = await q;
    if (error) console.warn("[CrowRules Cloud Listening] Episode lookup:", error.message);
    if (!data) {
      const match = track.src.match(/[?&]episode_id=([0-9a-f-]{36})/i);
      if (match) {
        const res = await sb.from("podcast_episodes").select("id,podcast_id,title,audio_url,artwork_url,thumbnail_url,duration_seconds,tags,published_at,podcasts(id,title,category,artwork_url)").eq("id", match[1]).maybeSingle();
        data = res.data;
      }
    }
    episodeCache.set(track.src, data || null);
    return data || null;
  }
  async function loadCloud() {
    if (!user) return;
    const uid = user.id;
    const [queue, history, playlists, favorites, saved] = await Promise.all([
      sb.from("podcast_listening_queue").select("id,episode_key,episode_title,audio_url,podcast_id,position,added_at").eq("user_id", uid).order("position", { ascending: true }),
      sb.from("podcast_listening_state").select("id,episode_key,episode_title,audio_url,podcast_id,position_seconds,duration_seconds,completed,last_played_at,podcasts(title,category)").eq("user_id", uid).order("last_played_at", { ascending: false }).limit(40),
      sb.from("podcast_playlists").select("id,name,description,is_public,created_at,updated_at,podcast_playlist_items(id,position,podcast_episodes(id,title,audio_url,artwork_url,thumbnail_url,podcast_id,podcasts(id,title,category,artwork_url)))").eq("user_id", uid).order("updated_at", { ascending: false }),
      sb.from("podcast_member_favorites").select("podcast_id,created_at,podcasts(id,title,category,artwork_url)").eq("user_id", uid),
      sb.from("podcast_user_saved_episodes").select("episode_id,created_at,podcast_episodes(id,title,audio_url,artwork_url,thumbnail_url,podcast_id,podcasts(id,title,category,artwork_url))").eq("user_id", uid).order("created_at", { ascending: false }).limit(40)
    ]);
    for (const [name, res] of Object.entries({queue,history,playlists,favorites,saved})) if (res.error) console.warn("[CrowRules Cloud Listening] "+name+":", res.error.message);
    cloud.queue = queue.data || []; cloud.history = history.data || []; cloud.playlists = playlists.data || [];
    cloud.favorites = favorites.data || []; cloud.saved = saved.data || [];
    await loadRecommendations();
    // A fresh device restores the cloud queue into the existing local player hub.
    if (!localQueue().length && cloud.queue.length) {
      writeLocalQueue(cloud.queue.map(x => ({ src:x.audio_url || "", title:x.episode_title || "Podcast episode", artist:"CrowRules Podcasting", artwork:"https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png", duration:0, addedAt:Date.parse(x.added_at || "") || Date.now() })).filter(x=>x.src));
    } else if (localQueue().length) await syncQueue();
    render();
  }
  async function loadRecommendations() {
    const { data, error } = await sb.from("podcast_episodes")
      .select("id,podcast_id,title,description,audio_url,artwork_url,thumbnail_url,tags,published_at,podcasts(id,title,category,artwork_url)")
      .eq("status","published").eq("is_active",true).order("published_at",{ascending:false}).limit(60);
    if (error) { console.warn("[CrowRules Cloud Listening] Recommendations:",error.message); cloud.recommendations=[]; return; }
    const listened = new Set(cloud.history.map(x=>x.podcast_id).filter(Boolean));
    const favs = new Set(cloud.favorites.map(x=>x.podcast_id));
    const savedIds = new Set(cloud.saved.map(x=>x.episode_id));
    const categoryCounts = {};
    cloud.history.forEach(x=>{ const cat=x.podcasts?.category; if(cat)categoryCounts[cat]=(categoryCounts[cat]||0)+1; });
    cloud.favorites.forEach(x=>{ const cat=x.podcasts?.category; if(cat)categoryCounts[cat]=(categoryCounts[cat]||0)+3; });
    cloud.recommendations = (data||[]).filter(x=>!savedIds.has(x.id)).map(x=>({
      ...x,
      score:(favs.has(x.podcast_id)?8:0)+(listened.has(x.podcast_id)?4:0)+Math.min(6,categoryCounts[x.podcasts?.category]||0)
    })).sort((a,b)=>b.score-a.score || String(b.published_at||"").localeCompare(String(a.published_at||""))).slice(0,12);
  }
  async function syncQueue() {
    if (!user || saving) return;
    saving = true;
    try {
      const rows = localQueue().filter(x=>x.src).slice(0,100).map((x,i)=>({
        user_id:user.id, episode_key:x.src, episode_title:x.title || "Podcast episode",
        audio_url:x.src, position:i, added_at:new Date(x.addedAt || Date.now()).toISOString()
      }));
      if(rows.length){
        const result=await sb.from("podcast_listening_queue").upsert(rows,{onConflict:"user_id,episode_key"});
        if(result.error)throw result.error;
      }
      const result=await sb.from("podcast_listening_queue").select("episode_key").eq("user_id",user.id);
      if(result.error)throw result.error;
      const keep=new Set(rows.map(x=>x.episode_key));
      for(const item of result.data||[])if(!keep.has(item.episode_key)){
        const removed=await sb.from("podcast_listening_queue").delete().eq("user_id",user.id).eq("episode_key",item.episode_key);
        if(removed.error)throw removed.error;
      }
      cloud.queue=rows;render();
    } catch(e) { console.warn("[CrowRules Cloud Listening] Queue sync failed:",e.message); toast("Cloud queue could not sync. Your local queue is still saved."); }
    finally { saving=false; }
  }
  async function saveProgress(force=false) {
    if (!user || !audio || !audio.src) return;
    const now=Date.now(); if (!force && now-lastProgressAt<15000) return; lastProgressAt=now;
    const t=currentTrack(); if(!t) return;
    const ep=await lookupEpisode(t);
    const key=ep?.id || t.src;
    const row={
      user_id:user.id,podcast_id:ep?.podcast_id || null,episode_key:String(key),
      episode_title:ep?.title || t.title,audio_url:t.src,position_seconds:Math.max(0,t.position||0),
      duration_seconds:t.duration && t.duration>0?t.duration:(ep?.duration_seconds||null),
      completed:!!(audio.ended || (audio.duration>0 && audio.currentTime/audio.duration>=0.95)),
      last_played_at:new Date().toISOString(),updated_at:new Date().toISOString()
    };
    const {error}=await sb.from("podcast_listening_state").upsert(row,{onConflict:"user_id,episode_key"});
    if(error) console.warn("[CrowRules Cloud Listening] Progress save:",error.message);
    else if(force) { if(ep?.id){const recent=await sb.from("podcast_user_recently_played").upsert({user_id:user.id,episode_id:ep.id,play_position_seconds:Math.floor(t.position||0),last_played_at:new Date().toISOString()},{onConflict:"user_id,episode_id"});if(recent.error)console.warn("[CrowRules Cloud Listening] Recent history:",recent.error.message);} const {data}=await sb.from("podcast_listening_state").select("*").eq("user_id",user.id).order("last_played_at",{ascending:false}).limit(40); cloud.history=data||[]; render(); }
  }
  async function saveCurrentEpisode() {
    const t=currentTrack(); if(!t){toast("Start an episode first.");return}
    const ep=await lookupEpisode(t); if(!ep){toast("This audio isn't linked to a published CrowRules episode yet.");return}
    const {error}=await sb.from("podcast_user_saved_episodes").upsert({user_id:user.id,episode_id:ep.id},{onConflict:"user_id,episode_id"});
    if(error){toast("Could not save episode: "+error.message);return}
    await loadCloud(); toast("Episode saved to your library.");
  }
  async function toggleFavorite() {
    const t=currentTrack(); const ep=await lookupEpisode(t);
    if(!ep?.podcast_id){toast("Play an episode from a show to favorite that show.");return}
    const exists=cloud.favorites.some(x=>x.podcast_id===ep.podcast_id);
    const result=exists
      ? await sb.from("podcast_member_favorites").delete().eq("user_id",user.id).eq("podcast_id",ep.podcast_id)
      : await sb.from("podcast_member_favorites").insert({user_id:user.id,podcast_id:ep.podcast_id});
    if(result.error){toast("Favorite could not be updated: "+result.error.message);return}
    await loadCloud();toast(exists?"Show removed from favorites.":"Show added to favorites.");
  }
  async function createPlaylist() {
    const name=prompt("Name your playlist"); if(!name?.trim())return;
    const {data,error}=await sb.from("podcast_playlists").insert({user_id:user.id,name:name.trim().slice(0,80),description:"",is_public:false}).select("id,name").single();
    if(error){toast("Playlist could not be created: "+error.message);return}
    await loadCloud();toast("Playlist created: "+data.name);
  }
  async function addCurrentToPlaylist(id) {
    const ep=await lookupEpisode(currentTrack()); if(!ep){toast("Play a published CrowRules episode first.");return}
    const {error}=await sb.from("podcast_playlist_items").upsert({playlist_id:id,episode_id:ep.id,position:0},{onConflict:"playlist_id,episode_id"});
    if(error){toast("Could not add episode: "+error.message);return}
    toast("Episode added to playlist.");
  }
  async function playTrack(track, resumeAt=0) {
    if(!track?.audio_url)return;
    const el=audio || $(".player audio") || $("audio"); if(!el){toast("The audio player isn't available on this page.");return}
    audio=el; el.src=track.audio_url;
    if(resumeAt>0)el.addEventListener("loadedmetadata",()=>{try{el.currentTime=Math.min(resumeAt,el.duration||resumeAt)}catch{}},{once:true});
    const root=el.closest(".player")||document;
    const title=$(".player-meta b",root),artist=$(".player-meta small",root),art=$(".player-meta img",root);
    if(title)title.textContent=track.title||"Podcast episode";
    if(artist)artist.textContent=track.podcasts?.title||track.podcast_title||"CrowRules Podcasting";
    if(art&&(track.artwork_url||track.thumbnail_url||track.podcasts?.artwork_url))art.src=track.artwork_url||track.thumbnail_url||track.podcasts?.artwork_url;
    el.play().catch(()=>toast("Tap Play to start this episode."));
  }
  function toast(message) {
    let node=$("#cr-cloud-toast"); if(!node){node=document.createElement("div");node.id="cr-cloud-toast";node.style.cssText="position:fixed;left:50%;bottom:calc(90px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;background:#18181d;color:white;border:1px solid #b88b45;border-radius:10px;padding:10px 14px;max-width:90vw;font:13px system-ui;box-shadow:0 8px 30px #0009";document.body.append(node)}
    node.textContent=message;node.hidden=false;clearTimeout(node._timer);node._timer=setTimeout(()=>node.hidden=true,3200);
  }
  function render() {
    if(!panel)return;
    const isFav=cloud.favorites.length;
    const queue=cloud.queue.map(x=>'<div class="cr-cloud-row"><span>'+esc(x.episode_title||x.episode_key)+'</span><button data-cloud="play-cloud-queue" data-key="'+esc(x.episode_key)+'">Play</button></div>').join("");
    const history=cloud.history.slice(0,10).map(x=>'<div class="cr-cloud-row"><span>'+esc(x.episode_title||"Episode")+(x.completed?" · Finished":"")+'</span><button data-cloud="resume" data-key="'+esc(x.episode_key)+'">Resume</button></div>').join("");
    const favorites=cloud.favorites.map(x=>'<div class="cr-cloud-row"><span>'+esc(x.podcasts?.title||"Favorite show")+'</span></div>').join("");
    const saved=cloud.saved.slice(0,10).map(x=>'<div class="cr-cloud-row"><span>'+esc(x.podcast_episodes?.title||"Saved episode")+'</span></div>').join("");
    const playlists=cloud.playlists.map(x=>'<div class="cr-cloud-playlist"><div class="cr-cloud-row"><strong>'+esc(x.name)+'</strong><button data-cloud="add-playlist" data-id="'+x.id+'">＋ Current episode</button></div>'+((x.podcast_playlist_items||[]).sort((a,b)=>a.position-b.position).map(item=>{const ep=item.podcast_episodes;return ep?'<div class="cr-cloud-row cr-cloud-sub"><span>'+esc(ep.title)+'</span><button data-cloud="play-playlist-item" data-id="'+ep.id+'">Play</button></div>':''}).join("")||'<p>No episodes added yet.</p>')+'</div>').join("");
    const recs=cloud.recommendations.slice(0,8).map(x=>'<div class="cr-cloud-row"><span>'+esc(x.title)+' <small>· '+esc(x.podcasts?.title||"CrowRules")+'</small></span><button data-cloud="play-rec" data-id="'+x.id+'">Play</button></div>').join("");
    panel.innerHTML='<div class="cr-cloud-head"><div><strong>Cloud Listening</strong><small>'+(user?esc(user.email||"Signed-in member")+" · synced":"Not signed in")+'</small></div><button data-cloud="close" aria-label="Close">×</button></div>'+
      '<div class="cr-cloud-actions"><button data-cloud="sync">↻ Sync queue</button><button data-cloud="save">♡ Save episode</button><button data-cloud="favorite">★ Favorite show</button><button data-cloud="create">＋ New playlist</button></div>'+
      '<section><h4>Playlists</h4>'+(playlists||'<p>No playlists yet. Create one to start collecting episodes.</p>')+'</section>'+
      '<section><h4>Cloud queue</h4>'+(queue||'<p>Your synced queue is empty.</p>')+'</section>'+
      '<section><h4>Recently played</h4>'+(history||'<p>Your cross-device listening history appears here after you listen while signed in.</p>')+'</section>'+
      '<section><h4>Saved episodes</h4>'+(saved||'<p>No saved episodes yet.</p>')+'</section>'+
      '<section><h4>Favorite shows ('+isFav+')</h4>'+(favorites||'<p>No favorite shows yet.</p>')+'</section>'+
      '<section><h4>Recommended for you</h4>'+(recs||'<p>Recommendations will appear as published episodes become available.</p>')+'</section>';
  }
  function install() {
    if($("#cr-cloud-listening-launch"))return;
    const style=document.createElement("style");
    style.textContent=`
      #cr-cloud-listening-launch{position:fixed;right:14px;bottom:calc(132px + env(safe-area-inset-bottom));z-index:132;background:#151515;color:#fff;border:1px solid #b88b45;border-radius:999px;padding:10px 13px;font:700 12px system-ui;box-shadow:0 5px 20px #0008}
      #cr-cloud-listening-panel{position:fixed;z-index:133;right:12px;bottom:calc(180px + env(safe-area-inset-bottom));width:min(430px,calc(100vw - 24px));max-height:min(72vh,680px);overflow:auto;background:#101014;color:#f7f7f7;border:1px solid #74572e;border-radius:18px;padding:15px;box-shadow:0 18px 60px #000c;font:13px/1.45 system-ui}
      #cr-cloud-listening-panel[hidden]{display:none}#cr-cloud-listening-panel button{background:#26262d;color:#fff;border:1px solid #444;border-radius:8px;padding:7px 9px;font:inherit}
      .cr-cloud-head{display:flex;justify-content:space-between;align-items:center;gap:10px}.cr-cloud-head strong,.cr-cloud-head small{display:block}.cr-cloud-head strong{font-size:16px}.cr-cloud-head small{color:#aaa}
      .cr-cloud-actions{display:flex;gap:7px;flex-wrap:wrap;margin:14px 0}.cr-cloud-actions button{border-color:#76562c!important}
      #cr-cloud-listening-panel section{margin-top:15px}#cr-cloud-listening-panel h4{color:#e6bd72;margin:0 0 7px}
      .cr-cloud-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #ffffff18}
      .cr-cloud-row>span{min-width:0;overflow:hidden;text-overflow:ellipsis}.cr-cloud-row small{color:#aaa}.cr-cloud-sub{padding-left:14px}.cr-cloud-playlist{border-bottom:1px solid #ffffff14;padding-bottom:5px}
      @media(min-width:761px){#cr-cloud-listening-launch{bottom:72px}#cr-cloud-listening-panel{bottom:120px}}
    `;
    document.head.append(style);
    const button=document.createElement("button");button.id="cr-cloud-listening-launch";button.type="button";button.textContent="☁ Cloud Library";
    panel=document.createElement("aside");panel.id="cr-cloud-listening-panel";panel.hidden=true;panel.setAttribute("aria-label","Cloud listening library");
    document.body.append(button,panel);
    button.addEventListener("click",async()=>{panel.hidden=!panel.hidden;if(!panel.hidden){await authenticate();render()}});
    panel.addEventListener("click",async e=>{
      const b=e.target.closest("button[data-cloud]");if(!b)return;
      const action=b.dataset.cloud;
      if(action==="close"){panel.hidden=true;return}
      if(!user){toast("Sign in to use cloud listening.");return}
      if(action==="sync")await syncQueue();
      if(action==="play-cloud-queue"){const item=cloud.queue.find(x=>x.episode_key===b.dataset.key);if(item)playTrack({audio_url:item.audio_url,title:item.episode_title});}
      if(action==="save")await saveCurrentEpisode();
      if(action==="favorite")await toggleFavorite();
      if(action==="create")await createPlaylist();
      if(action==="add-playlist")await addCurrentToPlaylist(b.dataset.id);
      if(action==="resume"){const row=cloud.history.find(x=>x.episode_key===b.dataset.key);if(row)playTrack({audio_url:row.audio_url,title:row.episode_title},Number(row.position_seconds||0));}
      if(action==="play-playlist-item"){const item=cloud.playlists.flatMap(x=>x.podcast_playlist_items||[]).find(x=>x.podcast_episodes?.id===b.dataset.id);if(item?.podcast_episodes)playTrack(item.podcast_episodes);}
      if(action==="play-rec"){const ep=cloud.recommendations.find(x=>x.id===b.dataset.id);if(ep)playTrack({...ep,artwork_url:ep.artwork_url||ep.thumbnail_url});}
    });
  }
  async function authenticate() {
    const {data,error}=await sb.auth.getUser();
    if(error){console.warn("[CrowRules Cloud Listening] Auth:",error.message);user=null}
    else user=data?.user||null;
    if(user)await loadCloud();
    else {
      panel.innerHTML='<div class="cr-cloud-head"><strong>Cloud Listening</strong><button data-cloud="close">×</button></div><p>Sign in to sync your queue, history, playlists and favorites across devices.</p><a href="/podcasting/login.html" style="color:#e6bd72">Sign in to CrowRules Podcasting</a>';
    }
  }
  async function start() {
    install();
    function bindAudio(){const el=$(".player audio")||$("audio");if(!el||el.dataset.crCloudListeningBound)return;audio=el;el.dataset.crCloudListeningBound="1";["play","pause","ended","timeupdate","loadedmetadata"].forEach(ev=>el.addEventListener(ev,()=>{if(ev==="play")saveProgress(true);if(ev==="timeupdate")saveProgress(false);if(ev==="pause"||ev==="ended")saveProgress(true)}));}
    bindAudio();
    const audioObserver=new MutationObserver(bindAudio);audioObserver.observe(document.body,{childList:true,subtree:true});
    window.addEventListener("cr-listening-queue-changed",()=>{if(user)syncQueue()});
    await authenticate();
    sb.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;if(user)loadCloud();else{cloud={queue:[],history:[],playlists:[],favorites:[],saved:[],recommendations:[]};render()}});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
