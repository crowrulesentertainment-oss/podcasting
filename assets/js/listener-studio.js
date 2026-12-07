import { supabase } from "./supabase-client.js";

const app=document.querySelector("[data-listener-app]");
const signIn=document.querySelector("[data-listener-signin]");
if(app&&signIn){
  const one=s=>document.querySelector(s);
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text??"");return el;};
  const safeUrl=value=>{try{const u=new URL(value);return u.protocol==="https:"?u.href:"";}catch{return "";}};
  const mediaUrl=value=>{const url=safeUrl(value);return url&&/\.(mp3|m4a|aac|wav|ogg|opus|webm|flac)(?:$)/i.test(new URL(url).pathname)?url:"";};
  const videoUrl=value=>{const url=safeUrl(value);return url&&/\.(mp4|webm|ogv)(?:$)/i.test(new URL(url).pathname)?url:"";};
  const formatTime=value=>{const n=Math.max(0,Number(value)||0);return n>=3600?Math.floor(n/3600)+" hr "+Math.floor(n%3600/60)+" min":Math.floor(n/60)+" min";};
  const empty=message=>make("p","cr-listener-empty",message);
  const status=(selector,message)=>{const el=one(selector);if(el)el.textContent=message||"";};
  const prefsKey="cr-listener-preferences-v1";
  let user=null,profile=null,follows=[],history=[],progress=[],playlists=[],episodes=new Map(),shows=new Map(),lastProgressWrite=0;
  let preferences={};try{preferences=JSON.parse(localStorage.getItem(prefsKey)||"{}");}catch{}
  const prefRemember=one("[data-pref-remember]"),prefRecommendations=one("[data-pref-recommendations]");
  if(prefRemember)prefRemember.checked=preferences.rememberQueue!==false;
  if(prefRecommendations)prefRecommendations.checked=preferences.personalize!==false;
  const savePrefs=()=>{try{localStorage.setItem(prefsKey,JSON.stringify({rememberQueue:prefRemember?.checked!==false,personalize:prefRecommendations?.checked!==false}));}catch{}};
  prefRemember?.addEventListener("change",savePrefs);prefRecommendations?.addEventListener("change",savePrefs);

  function cardArt(url,title){
    const src=safeUrl(url);
    if(src){const img=make("img","cr-listener-card__art");img.src=src;img.alt="";img.loading="lazy";return img;}
    return make("div","cr-listener-card__art",String(title||"CR").slice(0,2).toUpperCase());
  }
  function trackFor(ep){
    const show=shows.get(ep.podcast_id)||{};
    return {id:ep.id,podcast_id:ep.podcast_id,title:ep.title,podcastTitle:show.title||"CrowRules Podcasting",artwork_url:safeUrl(ep.thumbnail_url)||safeUrl(show.artwork_url),audio_url:mediaUrl(ep.audio_url),video_url:videoUrl(ep.video_url)};
  }
  function playEpisode(ep,startAt=0){const track=trackFor(ep);if(track.audio_url||track.video_url)window.CrowRulesPlayer?.play(track,startAt);}
  async function loadCatalog(ids){
    const unique=[...new Set(ids.filter(Boolean))];if(!unique.length)return;
    const result=await supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status").in("id",unique).eq("status","published").not("published_at","is",null);
    if(result.error)throw result.error;
    for(const ep of result.data||[])episodes.set(ep.id,ep);
    const showIds=[...new Set((result.data||[]).map(ep=>ep.podcast_id).filter(Boolean))];
    if(showIds.length){const rows=await supabase.from("podcasts").select("id,title,category,artwork_url,author_name,status").in("id",showIds).eq("status","published");if(rows.error)throw rows.error;for(const row of rows.data||[])shows.set(row.id,row);}
  }
  async function refresh(){
    const results=await Promise.all([
      supabase.from("cr_podcast_profiles_v5").select("user_id,handle,display_name,bio,avatar_url,is_public").eq("user_id",user.id).maybeSingle(),
      supabase.from("cr_podcast_follows_65").select("podcast_id,created_at").eq("follower_id",user.id).order("created_at",{ascending:false}),
      supabase.from("cr_listener_history_652").select("episode_id,podcast_id,seconds,completed,last_played_at").eq("user_id",user.id).order("last_played_at",{ascending:false}).limit(60),
      supabase.from("cr_podcast_playback_progress").select("episode_id,position_seconds,duration_seconds,progress_percent,completed,last_played_at").eq("user_id",user.id).eq("completed",false).order("last_played_at",{ascending:false}).limit(20),
      supabase.from("cr_podcast_playlists_v5").select("id,name,description,is_public,created_at,updated_at").eq("user_id",user.id).order("updated_at",{ascending:false})
    ]);
    for(const result of results)if(result.error)throw result.error;
    profile=results[0].data;follows=results[1].data||[];history=results[2].data||[];progress=results[3].data||[];playlists=results[4].data||[];
    await loadCatalog([...history.map(x=>x.episode_id),...progress.map(x=>x.episode_id)]);
    const followIds=follows.map(x=>x.podcast_id);
    if(followIds.length){const rows=await supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,status").in("id",followIds).eq("status","published");if(rows.error)throw rows.error;for(const row of rows.data||[])shows.set(row.id,row);}
    renderAll();
  }
  function renderStats(){
    one("[data-stat-follows]").textContent=String(follows.length);
    one("[data-stat-history]").textContent=String(history.length);
    one("[data-stat-playlists]").textContent=String(playlists.length);
    one("[data-stat-time]").textContent=formatTime(history.reduce((sum,item)=>sum+(Number(item.seconds)||0),0));
    one("[data-history-count]").textContent=history.length+" episodes";
    one("[data-continue-count]").textContent=progress.length+" episodes";
  }
  function playlistAddControl(ep){
    if(!playlists.length)return null;
    const select=make("select","cr-inline-select");select.setAttribute("aria-label","Choose a playlist");
    for(const list of playlists){const option=make("option","",list.name);option.value=list.id;select.append(option);}
    const button=make("button","cr-button cr-button--secondary","Save");button.type="button";
    button.addEventListener("click",async()=>{button.disabled=true;try{const result=await supabase.from("cr_podcast_playlist_items_v5").upsert({playlist_id:select.value,episode_id:ep.id},{onConflict:"playlist_id,episode_id"});if(result.error)throw result.error;status("[data-playlist-status]","Episode saved to playlist.");}catch(e){status("[data-playlist-status]",e.message||"Could not save this episode.");}finally{button.disabled=false;}});
    const wrap=make("span","cr-save-control");wrap.append(select,button);return wrap;
  }
  function renderContinue(){
    const root=one("[data-continue-list]");root.replaceChildren();
    for(const item of progress){const ep=episodes.get(item.episode_id);if(!ep)continue;const show=shows.get(ep.podcast_id)||{};const card=make("article","cr-listener-card");card.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));const body=make("div","cr-listener-card__body");body.append(make("h3","",ep.title),make("p","",show.title||"CrowRules Podcast"));const pct=Math.max(0,Math.min(100,Number(item.progress_percent)||0));const bar=make("div","cr-listener-progress");const fill=make("span");fill.style.width=pct+"%";bar.append(fill);body.append(bar,make("p","",Math.round(pct)+"% complete · "+formatTime(item.position_seconds)+" listened"));const actions=make("div","cr-listener-card__actions");const play=make("button","cr-button cr-button--primary","Resume");play.type="button";play.addEventListener("click",()=>playEpisode(ep,Number(item.position_seconds)||0));actions.append(play);const save=playlistAddControl(ep);if(save)actions.append(save);body.append(actions);card.append(body);root.append(card);}
    if(!root.children.length)root.append(empty("No unfinished episodes yet. Start listening from Discover and your progress will appear here."));
  }
  function renderFollowing(){
    const root=one("[data-following-list]");root.replaceChildren();
    for(const item of follows){const show=shows.get(item.podcast_id);if(!show)continue;const card=make("article","cr-listener-card");card.append(cardArt(show.artwork_url,show.title));const body=make("div","cr-listener-card__body");const title=make("h3","");const link=make("a","",show.title);link.href="podcast.html?id="+encodeURIComponent(show.id);title.append(link);body.append(title,make("p","",show.category||"Podcast"),make("p","",show.description||"A show you follow."));const actions=make("div","cr-listener-card__actions");const open=make("a","cr-button cr-button--secondary","View show");open.href=link.href;actions.append(open);const unfollow=make("button","cr-button cr-button--quiet","Unfollow");unfollow.type="button";unfollow.addEventListener("click",()=>unfollowShow(show.id));actions.append(unfollow);body.append(actions);card.append(body);root.append(card);}
    if(!root.children.length)root.append(empty("You are not following any shows yet. Visit Discover to find your next favorite."));
  }
  function renderHistory(){
    const root=one("[data-history-list]");root.replaceChildren();
    for(const item of history){const ep=episodes.get(item.episode_id);if(!ep)continue;const show=shows.get(ep.podcast_id)||{};const row=make("article","cr-history-row");row.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));const copy=make("div","");copy.append(make("h3","",ep.title),make("p","",(show.title||"CrowRules Podcast")+" · "+formatTime(item.seconds)+" listened · "+new Date(item.last_played_at).toLocaleDateString()));row.append(copy);const actions=make("div","cr-history-row__actions");const play=make("button","cr-button cr-button--primary","Play");play.type="button";play.addEventListener("click",()=>playEpisode(ep));actions.append(play);const save=playlistAddControl(ep);if(save)actions.append(save);row.append(actions);root.append(row);}
    if(!root.children.length)root.append(empty("Your listening history will appear here after you play an episode."));
  }
  async function loadPlaylistItems(playlistId){
    const result=await supabase.from("cr_podcast_playlist_items_v5").select("episode_id,position,added_at").eq("playlist_id",playlistId).order("position",{ascending:true});
    if(result.error)throw result.error;await loadCatalog((result.data||[]).map(item=>item.episode_id));return result.data||[];
  }
  async function renderPlaylists(){
    const root=one("[data-playlist-list]");root.replaceChildren();
    if(!playlists.length){root.append(empty("Create your first playlist above. Your playlists start private."));return;}
    for(const playlist of playlists){
      const card=make("article","cr-playlist-card");card.append(make("h3","",playlist.name),make("p","",playlist.description||"Your personal episode collection."),make("p","",playlist.is_public?"Public playlist":"Private playlist"));
      const actions=make("div","cr-listener-card__actions");const play=make("button","cr-button cr-button--primary","Play playlist");play.type="button";
      play.addEventListener("click",async()=>{play.disabled=true;try{const items=await loadPlaylistItems(playlist.id);const queue=items.map(item=>episodes.get(item.episode_id)).filter(Boolean).map(trackFor).filter(track=>track.audio_url||track.video_url);if(queue.length)window.CrowRulesPlayer?.setQueue(queue,0,true);else status("[data-playlist-status]","This playlist has no playable published episodes.");}catch(e){status("[data-playlist-status]",e.message||"Could not load playlist.");}finally{play.disabled=false;}});
      actions.append(play);const remove=make("button","cr-button cr-button--quiet","Delete");remove.type="button";
      remove.addEventListener("click",async()=>{if(!confirm("Delete this playlist and its saved episode list?"))return;remove.disabled=true;try{const result=await supabase.from("cr_podcast_playlists_v5").delete().eq("id",playlist.id).eq("user_id",user.id);if(result.error)throw result.error;await refresh();}catch(e){status("[data-playlist-status]",e.message||"Could not delete playlist.");}finally{remove.disabled=false;}});
      actions.append(remove);card.append(actions);const itemsBox=make("div","cr-playlist-card__items");
      try{const items=await loadPlaylistItems(playlist.id);for(const item of items){const ep=episodes.get(item.episode_id);if(!ep)continue;const line=make("div","cr-playlist-item");line.append(make("span","",ep.title));const playOne=make("button","cr-button cr-button--quiet","Play");playOne.type="button";playOne.addEventListener("click",()=>playEpisode(ep));line.append(playOne);itemsBox.append(line);}}catch{itemsBox.append(make("p","cr-muted","Playlist items could not be loaded."));}
      card.append(itemsBox);root.append(card);
    }
  }
  async function renderRecommendations(){
    const root=one("[data-recommendation-list]");root.replaceChildren();
    if(prefRecommendations?.checked===false){root.append(empty("Personalized recommendations are turned off in your listening preferences."));return;}
    const followedIds=new Set(follows.map(item=>item.podcast_id));const scores=new Map();
    for(const item of [...history,...progress]){const ep=episodes.get(item.episode_id);const show=ep&&shows.get(ep.podcast_id);if(show?.category)scores.set(show.category,(scores.get(show.category)||0)+1);}
    const categories=[...scores].sort((a,b)=>b[1]-a[1]).map(item=>item[0]);
    const result=await supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,status,is_featured").eq("status","published").order("is_featured",{ascending:false}).limit(40);
    if(result.error){root.append(empty("Recommendations are temporarily unavailable. Explore the directory for more shows."));return;}
    const rankingResult=await supabase.from("crp_podcast_rankings").select("podcast_id,plays,completions,follows,score").order("score",{ascending:false}).limit(40);
    const rankingMap=new Map((rankingResult.data||[]).map((row,index)=>[row.podcast_id,{rank:index+1,plays:Number(row.plays)||0,follows:Number(row.follows)||0}]));
    const ranked=(result.data||[]).filter(show=>!followedIds.has(show.id)).sort((a,b)=>{
      const ai=categories.indexOf(a.category),bi=categories.indexOf(b.category);
      const affinityA=ai<0?0:categories.length-ai,affinityB=bi<0?0:categories.length-bi;
      const rankA=rankingMap.get(a.id)?.rank||999,rankB=rankingMap.get(b.id)?.rank||999;
      return (affinityB-affinityA)||(rankA-rankB);
    });
    for(const show of ranked.slice(0,6)){const card=make("article","cr-listener-card");card.append(cardArt(show.artwork_url,show.title));const body=make("div","cr-listener-card__body");const title=make("h3","");const link=make("a","",show.title);link.href="podcast.html?id="+encodeURIComponent(show.id);title.append(link);const rank=rankingMap.get(show.id);const rankLabel=rank?"Network ranking #"+rank.rank+" · "+rank.plays+" plays · "+rank.follows+" follows":"";body.append(title,make("p","",show.category||"Podcast"));if(rankLabel)body.append(make("p","cr-muted",rankLabel));body.append(make("p","",show.description||"Discover this show from the CrowRules network."));const actions=make("div","cr-listener-card__actions");const follow=make("button","cr-button cr-button--primary","Follow show");follow.type="button";follow.addEventListener("click",()=>followShow(show.id));actions.append(follow);body.append(actions);card.append(body);root.append(card);}
    if(!root.children.length)root.append(empty("You are following every published show in the current catalog. Nice work."));
  }
  async function followShow(podcastId){try{const result=await supabase.from("cr_podcast_follows_65").upsert({podcast_id:podcastId,follower_id:user.id},{onConflict:"podcast_id,follower_id"});if(result.error)throw result.error;await refresh();}catch(e){status("[data-playlist-status]",e.message||"Follow could not be saved.");}}
  async function unfollowShow(podcastId){try{const result=await supabase.from("cr_podcast_follows_65").delete().eq("podcast_id",podcastId).eq("follower_id",user.id);if(result.error)throw result.error;await refresh();}catch(e){status("[data-playlist-status]",e.message||"Could not unfollow show.");}}
  function renderProfile(){
    const form=one("[data-profile-form]");if(!form)return;
    form.elements.display_name.value=profile?.display_name||"";form.elements.handle.value=profile?.handle||"";form.elements.bio.value=profile?.bio||"";form.elements.is_public.checked=profile?.is_public===true;
  }
  function renderAll(){renderStats();renderContinue();renderFollowing();renderHistory();renderProfile();renderPlaylists();renderRecommendations();}
  one("[data-profile-form]")?.addEventListener("submit",async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector("button[type=submit]");button.disabled=true;status("[data-profile-status]","Saving profile…");
    const handle=String(form.elements.handle.value||"").trim().replace(/^@/,"");
    const updates={user_id:user.id,display_name:String(form.elements.display_name.value||"").trim()||null,handle:handle||null,bio:String(form.elements.bio.value||"").trim()||null,is_public:form.elements.is_public.checked,updated_at:new Date().toISOString()};
    try{const result=await supabase.from("cr_podcast_profiles_v5").upsert(updates,{onConflict:"user_id"}).select("user_id,handle,display_name,bio,avatar_url,is_public").single();if(result.error)throw result.error;profile=result.data;renderProfile();status("[data-profile-status]","Your listener profile has been saved.");}catch(e){status("[data-profile-status]",e.message||"Profile could not be saved.");}finally{button.disabled=false;}
  });
  one("[data-playlist-form]")?.addEventListener("submit",async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector("button[type=submit]");button.disabled=true;
    const name=String(form.elements.name.value||"").trim(),description=String(form.elements.description.value||"").trim();
    try{const result=await supabase.from("cr_podcast_playlists_v5").insert({user_id:user.id,name,description:description||null,is_public:false});if(result.error)throw result.error;form.reset();status("[data-playlist-status]","Private playlist created.");await refresh();}catch(e){status("[data-playlist-status]",e.message||"Playlist could not be created.");}finally{button.disabled=false;}
  });
  async function savePlayback(event){
    const detail=event.detail||{},track=detail.track;if(!track?.id||!user?.id||!Number.isFinite(Number(detail.currentTime)))return;
    const now=Date.now();if(now-lastProgressWrite<45000)return;lastProgressWrite=now;
    const duration=Number(detail.duration)||null,position=Math.max(0,Math.floor(Number(detail.currentTime)||0)),completed=Boolean(duration&&position/duration>=.95),stamp=new Date().toISOString();
    const progressRow={user_id:user.id,episode_id:track.id,position_seconds:position,duration_seconds:duration,progress_percent:duration?Math.min(100,position/duration*100):0,completed,last_played_at:stamp,updated_at:stamp};
    const historyRow={user_id:user.id,podcast_id:track.podcast_id||null,episode_id:track.id,seconds:position,completed,last_played_at:stamp};
    const results=await Promise.all([supabase.from("cr_podcast_playback_progress").upsert(progressRow,{onConflict:"user_id,episode_id"}),supabase.from("cr_listener_history_652").upsert(historyRow,{onConflict:"user_id,episode_id"})]);
    if(results[0].error||results[1].error)console.warn("Listener progress sync was not saved",results[0].error||results[1].error);
  }
  supabase.auth.getSession().then(async result=>{
    if(result.error||!result.data.session?.user){signIn.hidden=false;app.hidden=true;return;}
    user=result.data.session.user;signIn.hidden=true;app.hidden=false;
    try{await refresh();}catch(e){console.error("Listener Studio could not load",e);for(const selector of ["[data-continue-list]","[data-following-list]","[data-history-list]","[data-playlist-list]","[data-recommendation-list]"])one(selector)?.replaceChildren(empty("This section could not be loaded. Refresh the page to try again."));}
  });
  supabase.auth.onAuthStateChange((event,session)=>{if(event==="SIGNED_OUT"||!session?.user){app.hidden=true;signIn.hidden=false;}});
}
