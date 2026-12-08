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
  let user=null,profile=null,follows=[],history=[],progress=[],playlists=[],savedEpisodes={},episodes=new Map(),shows=new Map(),lastProgressWrite=0;
  let followingActivity=[],unreadEpisodeAlerts=[],episodeAlertArchive=[],episodeAlertRetentionLimit=100,notificationPreferences={episodeAlerts:true,followingActivity:true,paused:false};
  let listenerAuthGeneration=0;
  async function activateListenerSession(session){
    const generation=++listenerAuthGeneration;
    if(!session?.user){
      user=null;profile=null;
      app.hidden=true;signIn.hidden=false;
      return;
    }
    user=session.user;
    signIn.hidden=true;app.hidden=false;
    try{
      await refresh();
      if(generation!==listenerAuthGeneration)return;
    }catch(e){
      if(generation!==listenerAuthGeneration)return;
      console.error("Listener Studio could not load",e);
      for(const selector of ["[data-continue-list]","[data-following-list]","[data-history-list]","[data-saved-list]","[data-playlist-list]","[data-recommendation-list]"])one(selector)?.replaceChildren(empty("This section could not be loaded. Refresh the page to try again."));
    }
  }
  // Keep auth callbacks synchronous: Supabase holds an internal auth lock while
  // notifying listeners. Defer database reads until after that callback has returned.
  let listenerAuthEventSeen=false;
  supabase.auth.onAuthStateChange((event,session)=>{
    if(event==="INITIAL_SESSION"||event==="SIGNED_IN"||event==="SIGNED_OUT"){
      listenerAuthEventSeen=true;
      window.setTimeout(()=>{void activateListenerSession(session);},0);
    }
  });
  // A defensive session read covers browsers where the initial auth event was
  // missed during module startup. Do not let it override a newer auth event.
  supabase.auth.getSession().then(({data,error})=>{
    if(error)throw error;
    if(!listenerAuthEventSeen)void activateListenerSession(data?.session||null);
  }).catch(error=>{
    console.error("Listener Studio could not restore your sign-in session",error);
    status("[data-listener-goal-status]","We couldn't restore your sign-in session. Please refresh or sign in again.");
  });

  let preferences={};try{preferences=JSON.parse(localStorage.getItem(prefsKey)||"{}");}catch{}
  const prefRemember=one("[data-pref-remember]"),prefRecommendations=one("[data-pref-recommendations]"),prefCategories=one("[data-pref-categories]");
  if(prefRemember)prefRemember.checked=preferences.rememberQueue!==false;
  if(prefRecommendations)prefRecommendations.checked=preferences.personalize!==false;
  if(prefCategories)prefCategories.value=Array.isArray(preferences.categories)?preferences.categories.join(", "):"";
  const savePrefs=()=>{try{localStorage.setItem(prefsKey,JSON.stringify({rememberQueue:prefRemember?.checked!==false,personalize:prefRecommendations?.checked!==false,categories:(prefCategories?.value||"").split(",").map(value=>value.trim()).filter(Boolean).slice(0,12)}));}catch{}};
  prefRemember?.addEventListener("change",savePrefs);prefRecommendations?.addEventListener("change",savePrefs);prefCategories?.addEventListener("change",savePrefs);prefCategories?.addEventListener("blur",savePrefs);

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
  function queueControls(ep){const wrap=make("span","cr-save-control");const add=make("button","cr-button cr-button--secondary","Add to queue");add.type="button";add.addEventListener("click",()=>{const ok=window.CrowRulesPlayer?.addToQueue(trackFor(ep));status("[data-playlist-status]",ok?"Episode added to your playback queue.":"Episode is already queued or has no playable media.");});const next=make("button","cr-button cr-button--quiet","Play next");next.type="button";next.addEventListener("click",()=>{const ok=window.CrowRulesPlayer?.playNext(trackFor(ep));status("[data-playlist-status]",ok?"Episode added to play next.":"Episode is already queued or has no playable media.");});wrap.append(add,next);return wrap;}
  async function loadCatalog(ids){
    const unique=[...new Set(ids.filter(Boolean))];if(!unique.length)return;
    const result=await supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status").in("id",unique).eq("status","published").not("published_at","is",null);
    if(result.error)throw result.error;
    for(const ep of result.data||[])episodes.set(ep.id,ep);
    const showIds=[...new Set((result.data||[]).map(ep=>ep.podcast_id).filter(Boolean))];
    if(showIds.length){const rows=await supabase.from("podcasts").select("id,title,category,artwork_url,author_name,status").in("id",showIds).eq("status","published");if(rows.error)throw rows.error;for(const row of rows.data||[])shows.set(row.id,row);}
  }
  function savedKey(){return "cr-listener-saved-episodes-v1:"+user.id;}
  function readLocalSaved(){try{const parsed=JSON.parse(localStorage.getItem(savedKey())||"{}");return parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed:{};}catch{return {};}}
  function persistSaved(){try{localStorage.setItem(savedKey(),JSON.stringify(savedEpisodes));}catch{status("[data-saved-status]","Browser storage is full; your local backup could not be updated.");}}
  async function loadSaved(){
    const local=readLocalSaved();
    const remote=await supabase.from("podcast_saved_episodes").select("episode_id,created_at").eq("user_id",user.id);
    if(remote.error)throw remote.error;
    const remoteIds=new Set((remote.data||[]).map(row=>row.episode_id));
    const legacyRows=Object.keys(local).filter(id=>!remoteIds.has(id)).map(episode_id=>({user_id:user.id,episode_id}));
    if(legacyRows.length){
      const migrated=await supabase.from("podcast_saved_episodes").upsert(legacyRows,{onConflict:"user_id,episode_id",ignoreDuplicates:true});
      if(migrated.error)throw migrated.error;
    }
    const latest=legacyRows.length?await supabase.from("podcast_saved_episodes").select("episode_id,created_at").eq("user_id",user.id):remote;
    if(latest.error)throw latest.error;
    savedEpisodes={};
    for(const row of latest.data||[]){
      const legacy=local[row.episode_id]||{};
      savedEpisodes[row.episode_id]={saved_at:row.created_at||legacy.saved_at||new Date().toISOString(),note:typeof legacy.note==="string"?legacy.note:""};
    }
    persistSaved();
  }
  function isSaved(episodeId){return Boolean(savedEpisodes[episodeId]);}
  async function toggleSaved(ep){
    const wasSaved=isSaved(ep.id);
    const buttonStatus=wasSaved?"Removing saved episode…":"Saving episode…";
    status("[data-saved-status]",buttonStatus);
    const result=wasSaved
      ?await supabase.from("podcast_saved_episodes").delete().eq("user_id",user.id).eq("episode_id",ep.id)
      :await supabase.from("podcast_saved_episodes").upsert({user_id:user.id,episode_id:ep.id},{onConflict:"user_id,episode_id"});
    if(result.error){status("[data-saved-status]",result.error.message||"Saved episode could not be updated.");return;}
    if(wasSaved)delete savedEpisodes[ep.id];
    else savedEpisodes[ep.id]={saved_at:new Date().toISOString(),note:""};
    persistSaved();renderStats();renderSaved();renderContinue();renderHistory();
    status("[data-saved-status]",wasSaved?"Episode removed from your saved episodes.":"Episode saved to your account and available across devices.");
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
    await loadSaved();
    await loadCatalog([...history.map(x=>x.episode_id),...progress.map(x=>x.episode_id),...Object.keys(savedEpisodes)]);
    const followIds=follows.map(x=>x.podcast_id);
    followingActivity=[];
    if(followIds.length){
      const activity=await supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at,duration_seconds,thumbnail_url").in("podcast_id",followIds).eq("status","published").not("published_at","is",null).order("published_at",{ascending:false}).limit(40);
      if(activity.error)throw activity.error;
      followingActivity=activity.data||[];
    }
    if(followIds.length){const rows=await supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,status").in("id",followIds).eq("status","published");if(rows.error)throw rows.error;for(const row of rows.data||[])shows.set(row.id,row);}
    await loadNotificationPreferences();
    renderAll();
  }
  function renderInsights(){
    const streakNode=one("[data-insight-streak]");
    const showNode=one("[data-insight-show]");
    const categoryNode=one("[data-insight-category]");
    if(!streakNode||!showNode||!categoryNode)return;
    const daySet=new Set(history.map(item=>{const date=new Date(item.last_played_at);return Number.isNaN(date.getTime())?"":date.toLocaleDateString("en-CA");}).filter(Boolean));
    const today=new Date();today.setHours(0,0,0,0);
    const todayKey=today.toLocaleDateString("en-CA");
    const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
    let cursor=daySet.has(todayKey)?today:daySet.has(yesterday.toLocaleDateString("en-CA"))?yesterday:null;
    let streak=0;
    while(cursor&&daySet.has(cursor.toLocaleDateString("en-CA"))){streak++;cursor.setDate(cursor.getDate()-1);}
    streakNode.textContent=String(streak);
    const showTotals=new Map(),categoryTotals=new Map();
    for(const item of history){const seconds=Math.max(0,Number(item.seconds)||0);const show=shows.get(item.podcast_id);if(show){showTotals.set(show.id,{title:show.title,seconds:(showTotals.get(show.id)?.seconds||0)+seconds});if(show.category)categoryTotals.set(show.category,(categoryTotals.get(show.category)||0)+seconds);}}
    const topShow=[...showTotals.values()].sort((a,b)=>b.seconds-a.seconds)[0];
    const topCategory=[...categoryTotals].sort((a,b)=>b[1]-a[1])[0];
    showNode.textContent=topShow?.title||"Not yet available";
    one("[data-insight-show-detail]").textContent=topShow?formatTime(topShow.seconds)+" listened":"Play a few episodes to see your top show.";
    categoryNode.textContent=topCategory?.[0]||"Not yet available";
    one("[data-insight-category-detail]").textContent=topCategory?formatTime(topCategory[1])+" listened":"Your category insights will appear here.";
    const totalSeconds=history.reduce((sum,item)=>sum+Math.max(0,Number(item.seconds)||0),0);
    const completed=history.filter(item=>item.completed===true).length;
    const validDurations=history.map(item=>Math.max(0,Number(item.seconds)||0)).filter(seconds=>seconds>0);
    const average=validDurations.length?totalSeconds/validDurations.length:0;
    one("[data-insight-total]").textContent=formatTime(totalSeconds);
    one("[data-insight-completed]").textContent=String(completed);
    one("[data-insight-average]").textContent=average?formatTime(average):"—";
    let sessionSeconds=0;try{sessionSeconds=Math.max(0,Number(sessionStorage.getItem("cr-listener-session-seconds-v1"))||0);}catch{}
    one("[data-insight-session]").textContent=formatTime(sessionSeconds);
    const days=Array.from({length:7},(_,offset)=>{const date=new Date();date.setHours(0,0,0,0);date.setDate(date.getDate()-(6-offset));const key=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");const seconds=history.filter(item=>{const played=new Date(item.last_played_at);return !Number.isNaN(played.getTime())&&played.getFullYear()===date.getFullYear()&&played.getMonth()===date.getMonth()&&played.getDate()===date.getDate();}).reduce((sum,item)=>sum+Math.max(0,Number(item.seconds)||0),0);return {label:date.toLocaleDateString(undefined,{weekday:"short"}),seconds,key};});
    const maxDay=Math.max(1,...days.map(day=>day.seconds));
    const bars=one("[data-insight-days]");bars.replaceChildren();
    for(const day of days){const item=make("div","cr-listener-day-bar");const value=make("span","cr-listener-day-bar__value",formatTime(day.seconds));const bar=make("div","cr-listener-day-bar__track");const fill=make("span","cr-listener-day-bar__fill");fill.style.height=(day.seconds?Math.max(4,day.seconds/maxDay*100):0)+"%";bar.append(fill);const label=make("small","",day.label);item.append(value,bar,label);item.setAttribute("aria-label",day.label+": "+formatTime(day.seconds));bars.append(item);}
    const topList=one("[data-insight-top-shows]");topList.replaceChildren();
    const ranked=[...showTotals.values()].sort((a,b)=>b.seconds-a.seconds).slice(0,5);
    if(!ranked.length)topList.append(empty("Your top shows will appear as you listen."));
    ranked.forEach((show,index)=>{const row=make("li","");const name=make("span","",show.title);const time=make("strong","",formatTime(show.seconds));row.append(name,time);topList.append(row);});
  }

  const achievementKey=()=> "cr-listener-achievements-v1:"+user.id;
  const goalKey=()=> "cr-listener-weekly-goal-v1:"+user.id;
  const readLocalJson=(key,fallback)=>{try{const value=JSON.parse(localStorage.getItem(key)||"null");return value&&typeof value==="object"?value:fallback;}catch{return fallback;}};
  function renderAchievements(){
    const list=one("[data-listener-achievements]");if(!list||!user)return;
    const earned=readLocalJson(achievementKey(),{});
    const totalSeconds=history.reduce((sum,item)=>sum+Math.max(0,Number(item.seconds)||0),0);
    const completed=history.filter(item=>item.completed===true).length;
    const days=new Set(history.map(item=>{const date=new Date(item.last_played_at);return Number.isNaN(date.getTime())?"":date.getFullYear()+"-"+date.getMonth()+"-"+date.getDate();}).filter(Boolean));
    const today=new Date();today.setHours(0,0,0,0);const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
    const keyFor=date=>date.getFullYear()+"-"+date.getMonth()+"-"+date.getDate();
    let cursor=days.has(keyFor(today))?today:days.has(keyFor(yesterday))?yesterday:null,streak=0;
    while(cursor&&days.has(keyFor(cursor))){streak++;cursor.setDate(cursor.getDate()-1);}
    const definitions=[
      {id:"first-listen",title:"First Listen",detail:"Play your first episode",value:history.length>0},
      {id:"episodes-10",title:"Ten Episodes",detail:"Complete 10 episodes",value:completed>=10},
      {id:"episodes-25",title:"Quarter Century",detail:"Complete 25 episodes",value:completed>=25},
      {id:"hour-listened",title:"One-Hour Explorer",detail:"Listen for one recorded hour",value:totalSeconds>=3600},
      {id:"five-hours",title:"Five-Hour Club",detail:"Listen for five recorded hours",value:totalSeconds>=18000},
      {id:"ten-hours",title:"Ten-Hour Journey",detail:"Listen for ten recorded hours",value:totalSeconds>=36000},
      {id:"streak-3",title:"Three-Day Rhythm",detail:"Listen on three consecutive days",value:streak>=3},
      {id:"streak-7",title:"A Full Week",detail:"Listen on seven consecutive days",value:streak>=7},
      {id:"follow-one",title:"A Voice to Follow",detail:"Follow your first show",value:follows.length>=1},
      {id:"follow-five",title:"Five Favorite Voices",detail:"Follow five shows",value:follows.length>=5}
    ];
    let changed=false;for(const item of definitions)if(item.value&&!earned[item.id]){earned[item.id]=new Date().toISOString();changed=true;}
    if(changed){try{localStorage.setItem(achievementKey(),JSON.stringify(earned));}catch{}}
    one("[data-achievement-count]").textContent+="";
    one("[data-achievement-count]").textContent=definitions.filter(item=>earned[item.id]).length+" of "+definitions.length+" earned";
    list.replaceChildren();
    for(const item of definitions){const unlocked=Boolean(earned[item.id]);const card=make("article","cr-listener-achievement"+(unlocked?" is-earned":" is-locked"));const icon=make("span","cr-listener-achievement__icon",unlocked?"★":"☆");icon.setAttribute("aria-hidden","true");const copy=make("div","cr-listener-achievement__copy");copy.append(make("strong","",item.title),make("p","",item.detail));const date=new Date(earned[item.id]);const state=make("span","cr-listener-achievement__state",unlocked?"Earned "+(Number.isNaN(date.getTime())?"":date.toLocaleDateString()):"In progress");card.append(icon,copy,state);list.append(card);}
    const goalInput=one("[data-listener-goal-minutes]"),goal=readLocalJson(goalKey(),{minutes:120}).minutes,safeGoal=Math.max(15,Math.min(2000,Math.round(Number(goal)||120)));
    if(goalInput&&document.activeElement!==goalInput)goalInput.value=String(safeGoal);
    const now=new Date(),start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-((start.getDay()+6)%7));
    const weekSeconds=history.filter(item=>{const date=new Date(item.last_played_at);return !Number.isNaN(date.getTime())&&date>=start&&date<=now;}).reduce((sum,item)=>sum+Math.max(0,Number(item.seconds)||0),0);
    const listened=Math.floor(weekSeconds/60),percent=Math.min(100,Math.round(listened/safeGoal*100));
    one("[data-listener-goal-progress]").setAttribute("aria-valuenow",String(percent));one("[data-listener-goal-fill]").style.width=percent+"%";one("[data-listener-goal-summary]").textContent=listened+" of "+safeGoal+" minutes this week ("+percent+"%).";
  }

  function renderStats(){
    one("[data-stat-follows]").textContent=String(follows.length);
    one("[data-stat-history]").textContent=String(history.length);
    one("[data-stat-playlists]").textContent=String(playlists.length);
    one("[data-stat-saved]").textContent=String(Object.keys(savedEpisodes).length);
    one("[data-saved-count]").textContent=Object.keys(savedEpisodes).length+" saved";
    one("[data-stat-time]").textContent=formatTime(history.reduce((sum,item)=>sum+(Number(item.seconds)||0),0));
    const dashboardContinue=one("[data-dashboard-continue]");if(dashboardContinue)dashboardContinue.textContent=String(progress.length);
    const dashboardFollowing=one("[data-dashboard-following]");if(dashboardFollowing)dashboardFollowing.textContent=String(follows.length);
    const dashboardSaved=one("[data-dashboard-saved]");if(dashboardSaved)dashboardSaved.textContent=String(Object.keys(savedEpisodes).length);
    one("[data-playlist-count]").textContent=playlists.length+" playlists";
    one("[data-history-count]").textContent=history.length+" episodes";
    one("[data-continue-count]").textContent=progress.length+" episodes";
  }
  function playlistAddControl(ep){
    if(!playlists.length)return null;
    const select=make("select","cr-inline-select");select.setAttribute("aria-label","Choose a playlist");
    for(const list of playlists){const option=make("option","",list.name);option.value=list.id;select.append(option);}
    const button=make("button","cr-button cr-button--secondary","Save");button.type="button";
    button.addEventListener("click",async()=>{button.disabled=true;try{
      const current=await supabase.from("cr_podcast_playlist_items_v5").select("position").eq("playlist_id",select.value).order("position",{ascending:false}).limit(1).maybeSingle();
      if(current.error)throw current.error;
      const position=(Number(current.data?.position)||0)+1;
      const result=await supabase.from("cr_podcast_playlist_items_v5").upsert({playlist_id:select.value,episode_id:ep.id,position},{onConflict:"playlist_id,episode_id"});
      if(result.error)throw result.error;status("[data-playlist-status]","Episode saved to playlist.");
    }catch(e){status("[data-playlist-status]",e.message||"Could not save this episode.");}finally{button.disabled=false;}});
    const wrap=make("span","cr-save-control");wrap.append(select,button);return wrap;
  }
  function savedControl(ep){const button=make("button","cr-button cr-button--quiet",isSaved(ep.id)?"♥ Saved":"♡ Save episode");button.type="button";button.setAttribute("aria-pressed",String(isSaved(ep.id)));button.addEventListener("click",()=>toggleSaved(ep));return button;}
  function renderContinue(){
    const root=one("[data-continue-list]");root.replaceChildren();
    for(const item of progress){const ep=episodes.get(item.episode_id);if(!ep)continue;const show=shows.get(ep.podcast_id)||{};const card=make("article","cr-listener-card");card.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));const body=make("div","cr-listener-card__body");body.append(make("h3","",ep.title),make("p","",show.title||"CrowRules Podcast"));const pct=Math.max(0,Math.min(100,Number(item.progress_percent)||0));const bar=make("div","cr-listener-progress");const fill=make("span");fill.style.width=pct+"%";bar.append(fill);body.append(bar,make("p","",Math.round(pct)+"% complete · "+formatTime(item.position_seconds)+" listened"));const actions=make("div","cr-listener-card__actions");const play=make("button","cr-button cr-button--primary","Resume");play.type="button";play.addEventListener("click",()=>playEpisode(ep,Number(item.position_seconds)||0));actions.append(play,savedControl(ep),queueControls(ep));const save=playlistAddControl(ep);if(save)actions.append(save);body.append(actions);card.append(body);root.append(card);}
    if(!root.children.length)root.append(empty("No unfinished episodes yet. Start listening from Discover and your progress will appear here."));
  }
  function renderFollowing(){
    const root=one("[data-following-list]");root.replaceChildren();
    for(const item of follows){const show=shows.get(item.podcast_id);if(!show)continue;const card=make("article","cr-listener-card");card.append(cardArt(show.artwork_url,show.title));const body=make("div","cr-listener-card__body");const title=make("h3","");const link=make("a","",show.title);link.href="podcast.html?id="+encodeURIComponent(show.id);title.append(link);body.append(title,make("p","",show.category||"Podcast"),make("p","",show.description||"A show you follow."));const actions=make("div","cr-listener-card__actions");const open=make("a","cr-button cr-button--secondary","View show");open.href=link.href;actions.append(open);const unfollow=make("button","cr-button cr-button--quiet","Unfollow");unfollow.type="button";unfollow.addEventListener("click",()=>unfollowShow(show.id));actions.append(unfollow);body.append(actions);card.append(body);root.append(card);}
    if(!root.children.length)root.append(empty("You are not following any shows yet. Visit Discover to find your next favorite."));
  }
  function notificationPreferencesKey(){return "cr-listener-notification-preferences-v1:"+user.id;}
  function readLocalNotificationPreferences(){
    try{const saved=JSON.parse(localStorage.getItem(notificationPreferencesKey())||"{}");return {episodeAlerts:saved.episodeAlerts!==false,followingActivity:saved.followingActivity!==false,paused:saved.paused===true};}
    catch{return {episodeAlerts:true,followingActivity:true,paused:false};}
  }
  function cacheNotificationPreferences(){
    try{localStorage.setItem(notificationPreferencesKey(),JSON.stringify(notificationPreferences));}
    catch{const note=one("[data-notification-preferences-status]");if(note)note.textContent="Browser backup unavailable; your account settings remain saved.";}
  }
  async function loadNotificationPreferences(){
    const local=readLocalNotificationPreferences();
    const result=await supabase.from("podcast_notification_preferences").select("follows,new_episodes").eq("user_id",user.id).maybeSingle();
    if(result.error)throw result.error;
    let remote=result.data;
    if(!remote){
      const created=await supabase.from("podcast_notification_preferences").insert({user_id:user.id,follows:local.followingActivity,new_episodes:local.episodeAlerts});
      if(created.error&&created.error.code!=="23505")throw created.error;
      const retry=await supabase.from("podcast_notification_preferences").select("follows,new_episodes").eq("user_id",user.id).single();
      if(retry.error)throw retry.error;
      remote=retry.data;
    }
    notificationPreferences={episodeAlerts:remote.new_episodes!==false,followingActivity:remote.follows!==false,paused:local.paused===true};
    cacheNotificationPreferences();
    const alerts=one("[data-pref-episode-alerts]"),activity=one("[data-pref-following-activity]"),paused=one("[data-pref-notifications-paused]");
    if(alerts)alerts.checked=notificationPreferences.episodeAlerts;
    if(activity)activity.checked=notificationPreferences.followingActivity;
    if(paused)paused.checked=notificationPreferences.paused;
  }
  async function saveNotificationPreferences(){
    const alerts=one("[data-pref-episode-alerts]"),activity=one("[data-pref-following-activity]"),paused=one("[data-pref-notifications-paused]");
    notificationPreferences={episodeAlerts:alerts?.checked!==false,followingActivity:activity?.checked!==false,paused:paused?.checked===true};
    const note=one("[data-notification-preferences-status]");
    try{
      const result=await supabase.from("podcast_notification_preferences").update({new_episodes:notificationPreferences.episodeAlerts,follows:notificationPreferences.followingActivity,updated_at:new Date().toISOString()}).eq("user_id",user.id);
      if(result.error)throw result.error;
      cacheNotificationPreferences();
      if(note)note.textContent=notificationPreferences.paused?"Notification center paused. New alerts will remain in your history.":"Notification preferences saved to your CrowRules account.";
      renderEpisodeAlerts();renderFollowingActivity();
    }catch(error){
      if(note)note.textContent=error.message||"Notification preferences could not be saved to your account.";
    }
  }
  function episodeAlertKey(){return "cr-listener-episode-alerts-v1:"+user.id;}
  function persistEpisodeAlertState(){
    const seen=new Set();
    try{const saved=JSON.parse(localStorage.getItem(episodeAlertKey())||"{}");if(Array.isArray(saved.seenIds))for(const id of saved.seenIds)if(typeof id==="string")seen.add(id);}catch{}
    for(const item of episodeAlertArchive)if(item.isRead)seen.add(item.id);
    localStorage.setItem(episodeAlertKey(),JSON.stringify({initialized:true,seenIds:[...seen].slice(-200),retentionLimit:episodeAlertRetentionLimit,alerts:episodeAlertArchive.slice(-episodeAlertRetentionLimit)}));
  }
  function loadEpisodeAlertState(){
    try{
      const raw=localStorage.getItem(episodeAlertKey());
      const saved=raw?JSON.parse(raw):null;
      if(!saved||!Array.isArray(saved.seenIds)){
        const baseline=followingActivity.map(ep=>ep.id);
        episodeAlertArchive=[];
        unreadEpisodeAlerts=[];
        localStorage.setItem(episodeAlertKey(),JSON.stringify({initialized:true,seenIds:baseline.slice(0,200),alerts:[]}));
        return;
      }
      const seen=new Set(saved.seenIds.filter(id=>typeof id==="string"));
      episodeAlertRetentionLimit=[30,60,100].includes(Number(saved.retentionLimit))?Number(saved.retentionLimit):100;
      const retention=one("[data-alert-archive-retention]");if(retention)retention.value=String(episodeAlertRetentionLimit);
      episodeAlertArchive=Array.isArray(saved.alerts)?saved.alerts.filter(item=>item&&typeof item.id==="string"&&typeof item.podcast_id==="string").slice(-episodeAlertRetentionLimit):[];
      const archived=new Set(episodeAlertArchive.map(item=>item.id));
      for(const ep of followingActivity){
        if(!seen.has(ep.id)&&!archived.has(ep.id)){
          episodeAlertArchive.push({...ep,detected_at:new Date().toISOString(),isRead:false});
          archived.add(ep.id);
        }
      }
      episodeAlertArchive=episodeAlertArchive.slice(-100);
      unreadEpisodeAlerts=episodeAlertArchive.filter(item=>!item.isRead);
      persistEpisodeAlertState();
    }catch{episodeAlertArchive=[];unreadEpisodeAlerts=[];}
  }
  function markEpisodeAlertsRead(){
    try{
      episodeAlertArchive=episodeAlertArchive.map(item=>({...item,isRead:true}));
      unreadEpisodeAlerts=[];
      persistEpisodeAlertState();
      renderEpisodeAlerts();
    }catch{const root=one("[data-episode-alert-list]");if(root)root.replaceChildren(empty("Browser storage is unavailable; alerts could not be marked as read."));}
  }
  function updateEpisodeAlertReadState(id,isRead){
    const item=episodeAlertArchive.find(entry=>entry.id===id);if(!item)return;
    try{
      episodeAlertArchive=episodeAlertArchive.map(entry=>entry.id===id?{...entry,isRead}:entry);
      unreadEpisodeAlerts=episodeAlertArchive.filter(entry=>!entry.isRead);
      persistEpisodeAlertState();renderEpisodeAlerts();
    }catch{status("[data-alert-archive-status]","Browser storage is unavailable; alert history could not be updated.");}
  }
  function renderEpisodeAlertArchive(){
    const root=one("[data-alert-archive-list]");if(!root)return;root.replaceChildren();
    const filter=one("[data-alert-archive-filter]")?.value||"all";
    const query=(one("[data-alert-archive-search]")?.value||"").trim().toLocaleLowerCase();
    const sort=one("[data-alert-archive-sort]")?.value||"newest";
    const items=episodeAlertArchive.filter(item=>filter==="all"||(filter==="unread"?!item.isRead:item.isRead)).filter(item=>{const show=shows.get(item.podcast_id)||{};return !query||String(item.title||"").toLocaleLowerCase().includes(query)||String(show.title||"").toLocaleLowerCase().includes(query);}).slice().sort((left,right)=>{if(sort==="title")return String(left.title||"").localeCompare(String(right.title||""));const l=Date.parse(left.published_at||left.detected_at)||0,r=Date.parse(right.published_at||right.detected_at)||0;return sort==="oldest"?l-r:r-l;});
    const count=one("[data-alert-archive-count]");if(count)count.textContent=episodeAlertArchive.length+" saved";
    const clearRead=one("[data-alert-archive-clear-read]");if(clearRead)clearRead.disabled=!episodeAlertArchive.some(item=>item.isRead);
    for(const item of items){
      const show=shows.get(item.podcast_id)||{};
      const row=make("article","cr-episode-alert cr-episode-alert--archived");row.setAttribute("role","listitem");row.setAttribute("aria-label",(item.isRead?"Read alert: ":"Unread alert: ")+(item.title||"New episode"));
      row.append(cardArt(item.thumbnail_url||show.artwork_url,item.title));
      const copy=make("div","cr-episode-alert__copy");
      const date=new Date(item.published_at||item.detected_at);
      const stateLabel=make("span","cr-episode-alert__label",item.isRead?"READ":"UNREAD");stateLabel.setAttribute("role","status");stateLabel.setAttribute("aria-label",item.isRead?"Read alert":"Unread alert");
      copy.append(stateLabel,make("h3","",item.title||"New episode"),make("p","",show.title||"A show you follow"));
      copy.append(make("p","cr-muted",Number.isNaN(date.getTime())?"Previously detected":date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"})));
      const actions=make("div","cr-listener-card__actions");
      const open=make("a","cr-button cr-button--secondary","Open episode");open.href="episode.html?id="+encodeURIComponent(item.id);open.setAttribute("aria-label","Open episode: "+(item.title||"New episode"));
      const toggle=make("button","cr-button cr-button--quiet",item.isRead?"Mark unread":"Mark read");toggle.type="button";toggle.dataset.alertArchiveToggle=item.id;toggle.dataset.alertArchiveRead=String(!item.isRead);toggle.setAttribute("aria-pressed",String(item.isRead));toggle.setAttribute("aria-label",(item.isRead?"Mark unread: ":"Mark read: ")+(item.title||"New episode"));
      actions.append(open,toggle);row.append(copy,actions);root.append(row);
    }
    if(!root.children.length)root.append(empty(filter==="unread"?"No unread alerts. You're all caught up.":filter==="read"?"No read alerts yet.":"No saved alerts yet. New releases from followed shows will appear here."));
  }

  function renderEpisodeAlerts(){
    const center=one("#notification-center");if(center)center.hidden=notificationPreferences.paused||(!notificationPreferences.episodeAlerts&&!notificationPreferences.followingActivity);
    const section=one("#episode-alerts");if(section)section.hidden=!notificationPreferences.episodeAlerts;
    const root=one("[data-episode-alert-list]");if(!root)return;root.replaceChildren();
    const count=one("[data-episode-alert-count]");if(count)count.textContent=unreadEpisodeAlerts.length+" unread";
    const markAll=one("[data-episode-alerts-read]");if(markAll)markAll.disabled=unreadEpisodeAlerts.length===0;
    const dashboardAlerts=one("[data-dashboard-alerts]");if(dashboardAlerts)dashboardAlerts.textContent=String(unreadEpisodeAlerts.length);
    const summary=one("[data-notification-center-summary]");if(summary)summary.textContent=unreadEpisodeAlerts.length+" unread · "+followingActivity.length+" updates";
    for(const ep of unreadEpisodeAlerts.slice(0,12)){
      const show=shows.get(ep.podcast_id)||{};
      const row=make("article","cr-episode-alert");row.setAttribute("role","listitem");row.setAttribute("aria-label","New episode: "+(ep.title||"New episode"));
      row.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));
      const copy=make("div","cr-episode-alert__copy");
      copy.append(make("span","cr-episode-alert__label","NEW EPISODE"),make("h3","",ep.title||"New episode"),make("p","",show.title||"A show you follow"));
      const open=make("a","cr-button cr-button--secondary","Open episode");open.href="episode.html?id="+encodeURIComponent(ep.id);
      row.append(copy,open);root.append(row);
    }
    if(!root.children.length)root.append(empty("You are all caught up. New episodes from followed shows will appear here."));
    renderEpisodeAlertArchive();
  }
  function renderFollowingActivity(){
    const center=one("#notification-center");if(center)center.hidden=!notificationPreferences.episodeAlerts&&!notificationPreferences.followingActivity;
    const section=one("#following-activity");if(section)section.hidden=!notificationPreferences.followingActivity;
    const root=one("[data-following-activity-list]");if(!root)return;root.replaceChildren();
    const count=one("[data-following-activity-count]");if(count)count.textContent=followingActivity.length+" updates";
    const summary=one("[data-notification-center-summary]");if(summary)summary.textContent=unreadEpisodeAlerts.length+" unread · "+followingActivity.length+" updates";
    for(const ep of followingActivity){
      const show=shows.get(ep.podcast_id)||{};
      const row=make("article","cr-following-activity");
      row.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));
      const copy=make("div","cr-following-activity__copy");
      const showLink=make("a","cr-following-activity__show",show.title||"A show you follow");
      showLink.href="podcast.html?id="+encodeURIComponent(ep.podcast_id);
      copy.append(showLink,make("h3","",ep.title||"New episode"));
      const date=new Date(ep.published_at);
      copy.append(make("p","",Number.isNaN(date.getTime())?"Recently published":date.toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"})+" · "+(show.category||"Podcast")));
      if(ep.description)copy.append(make("p","cr-muted",ep.description.slice(0,180)));
      const open=make("a","cr-button cr-button--secondary","View episode");
      open.href="episode.html?id="+encodeURIComponent(ep.id);
      row.append(copy,open);root.append(row);
    }
    if(!root.children.length)root.append(empty(follows.length?"No recently published episodes from your followed shows yet.":"Follow a show to see its new episodes here."));
  }
  function renderHistory(){
    const root=one("[data-history-list]");root.replaceChildren();
    let previousDay="";
    for(const item of history){const ep=episodes.get(item.episode_id);if(!ep)continue;const show=shows.get(ep.podcast_id)||{};const day=new Date(item.last_played_at).toLocaleDateString();if(day!==previousDay){root.append(make("h3","cr-history-day",day));previousDay=day;}const row=make("article","cr-history-row");row.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));const copy=make("div","");copy.append(make("h3","",ep.title),make("p","",(show.title||"CrowRules Podcast")+" · "+formatTime(item.seconds)+" listened"));row.append(copy);const actions=make("div","cr-history-row__actions");const play=make("button","cr-button cr-button--primary","Play");play.type="button";play.addEventListener("click",()=>playEpisode(ep));actions.append(play,savedControl(ep),queueControls(ep));const save=playlistAddControl(ep);if(save)actions.append(save);row.append(actions);root.append(row);}
    if(!root.children.length)root.append(empty("Your listening history will appear here after you play an episode."));
  }
  function renderSaved(){
    const root=one("[data-saved-list]");if(!root)return;root.replaceChildren();
    const filter=(one("[data-saved-filter]")?.value||"").trim().toLocaleLowerCase();
    const sort=one("[data-saved-sort]")?.value||"newest";
    const rows=Object.entries(savedEpisodes).map(([id,meta])=>({id,meta,ep:episodes.get(id)})).filter(item=>item.ep&&(!filter||item.ep.title.toLocaleLowerCase().includes(filter)||(shows.get(item.ep.podcast_id)?.title||"").toLocaleLowerCase().includes(filter)));
    rows.sort((a,b)=>sort==="title"?a.ep.title.localeCompare(b.ep.title):sort==="oldest"?new Date(a.meta.saved_at)-new Date(b.meta.saved_at):new Date(b.meta.saved_at)-new Date(a.meta.saved_at));
    for(const item of rows){const ep=item.ep,show=shows.get(ep.podcast_id)||{};const row=make("article","cr-history-row cr-saved-episode");row.append(cardArt(ep.thumbnail_url||show.artwork_url,ep.title));const copy=make("div","");copy.append(make("h3","",ep.title),make("p","",(show.title||"CrowRules Podcast")+" · Saved "+new Date(item.meta.saved_at).toLocaleDateString()));const note=make("textarea","cr-saved-note");note.rows=2;note.maxLength=500;note.placeholder="Add a private note about this episode…";note.value=item.meta.note||"";note.setAttribute("aria-label","Private note for "+ep.title);const saveNote=make("button","cr-button cr-button--secondary","Save note");saveNote.type="button";saveNote.addEventListener("click",()=>{savedEpisodes[item.id].note=note.value.trim();persistSaved();status("[data-saved-status]","Your private note was saved on this device.");});copy.append(note,saveNote);row.append(copy);const actions=make("div","cr-history-row__actions");const play=make("button","cr-button cr-button--primary","Play");play.type="button";play.addEventListener("click",()=>playEpisode(ep));const remove=make("button","cr-button cr-button--quiet","Remove");remove.type="button";remove.addEventListener("click",()=>toggleSaved(ep));actions.append(play,remove,queueControls(ep));const add=playlistAddControl(ep);if(add)actions.append(add);row.append(actions);root.append(row);}
    if(!root.children.length)root.append(empty(filter?"No saved episodes match your search.":"Your saved episodes will live here. Use “Save episode” in your listening history or Continue Listening."));
  }
  async function loadPlaylistItems(playlistId){
    const result=await supabase.from("cr_podcast_playlist_items_v5").select("episode_id,position,added_at").eq("playlist_id",playlistId).order("position",{ascending:true});
    if(result.error)throw result.error;await loadCatalog((result.data||[]).map(item=>item.episode_id));return result.data||[];
  }
  async function persistPlaylistOrder(playlistId,items){
    for(let index=0;index<items.length;index++){
      const result=await supabase.from("cr_podcast_playlist_items_v5").upsert({playlist_id:playlistId,episode_id:items[index].episode_id,position:index+1},{onConflict:"playlist_id,episode_id"});
      if(result.error)throw result.error;
    }
  }
  async function renderPlaylists(){
    const root=one("[data-playlist-list]");root.replaceChildren();
    if(!playlists.length){root.append(empty("Create your first playlist above. Your playlists start private."));return;}
    const filter=(one("[data-playlist-filter]")?.value||"").trim().toLocaleLowerCase();
    const sort=one("[data-playlist-sort]")?.value||"updated";
    const visible=[...playlists].filter(item=>!filter||item.name.toLocaleLowerCase().includes(filter)||(item.description||"").toLocaleLowerCase().includes(filter));
    visible.sort((a,b)=>sort==="name"?a.name.localeCompare(b.name):sort==="oldest"?new Date(a.created_at)-new Date(b.created_at):new Date(b.updated_at)-new Date(a.updated_at));
    for(const playlist of visible){
      const card=make("article","cr-playlist-card");
      const heading=make("div","cr-playlist-card__heading");
      const title=make("h3","",playlist.name);
      heading.append(title);
      card.append(heading,make("p","",playlist.description||"Your personal episode collection."),make("p","cr-playlist-visibility",playlist.is_public?"Public playlist":"Private playlist"));
      const actions=make("div","cr-listener-card__actions");
      const play=make("button","cr-button cr-button--primary","Play playlist");play.type="button";
      play.addEventListener("click",async()=>{play.disabled=true;try{const items=await loadPlaylistItems(playlist.id);const queue=items.map(item=>episodes.get(item.episode_id)).filter(Boolean).map(trackFor).filter(track=>track.audio_url||track.video_url);if(queue.length)window.CrowRulesPlayer?.setQueue(queue,0,true);else status("[data-playlist-status]","This playlist has no playable published episodes.");}catch(e){status("[data-playlist-status]",e.message||"Could not load playlist.");}finally{play.disabled=false;}});
      const edit=make("button","cr-button cr-button--secondary","Edit details");edit.type="button";
      const remove=make("button","cr-button cr-button--quiet","Delete playlist");remove.type="button";
      remove.addEventListener("click",async()=>{if(!confirm("Delete this playlist and its saved episode list?"))return;remove.disabled=true;try{const result=await supabase.from("cr_podcast_playlists_v5").delete().eq("id",playlist.id).eq("user_id",user.id);if(result.error)throw result.error;await refresh();}catch(e){status("[data-playlist-status]",e.message||"Could not delete playlist.");}finally{remove.disabled=false;}});
      actions.append(play,edit,remove);card.append(actions);
      const editForm=make("form","cr-playlist-edit cr-panel");editForm.hidden=true;
      const nameLabel=make("label");nameLabel.append(make("span","","Playlist name"));const nameInput=make("input");nameInput.name="name";nameInput.maxLength=60;nameInput.required=true;nameInput.value=playlist.name;nameLabel.append(nameInput);
      const descLabel=make("label");descLabel.append(make("span","","Description"));const descInput=make("textarea");descInput.name="description";descInput.maxLength=500;descInput.rows=3;descInput.value=playlist.description||"";descLabel.append(descInput);
      const publicLabel=make("label","cr-playlist-public-toggle");const publicInput=make("input");publicInput.type="checkbox";publicInput.name="is_public";publicInput.checked=playlist.is_public===true;publicLabel.append(publicInput,make("span","","Make this playlist public"));
      const save=make("button","cr-button cr-button--primary","Save changes");save.type="submit";const cancel=make("button","cr-button cr-button--quiet","Cancel");cancel.type="button";cancel.addEventListener("click",()=>{editForm.hidden=true;});
      editForm.append(nameLabel,descLabel,publicLabel,save,cancel);
      edit.addEventListener("click",()=>{editForm.hidden=!editForm.hidden;});
      editForm.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{const result=await supabase.from("cr_podcast_playlists_v5").update({name:nameInput.value.trim(),description:descInput.value.trim()||null,is_public:publicInput.checked,updated_at:new Date().toISOString()}).eq("id",playlist.id).eq("user_id",user.id).select("id,name,description,is_public,created_at,updated_at").single();if(result.error)throw result.error;Object.assign(playlist,result.data);status("[data-playlist-status]", "Playlist details and visibility updated.");await refresh();}catch(e){status("[data-playlist-status]",e.message||"Playlist could not be updated.");}finally{save.disabled=false;}});
      card.append(editForm);
      const itemsBox=make("div","cr-playlist-card__items");itemsBox.setAttribute("aria-label","Playlist episodes. Drag an episode to reorder.");
      try{
        const items=await loadPlaylistItems(playlist.id);
        const firstEpisode=episodes.get(items[0]?.episode_id);
        const firstShow=firstEpisode?shows.get(firstEpisode.podcast_id)||{}:{};
        const artwork=firstEpisode&&(firstEpisode.thumbnail_url||firstShow.artwork_url);
        if(artwork)card.insertBefore(cardArt(artwork,playlist.name),heading);
        card.insertBefore(make("p","cr-playlist-item-count",items.length+" saved episodes"),actions);
        let dragged=null;
        for(const item of items){
          const ep=episodes.get(item.episode_id);if(!ep)continue;
          const line=make("div","cr-playlist-item");line.draggable=true;line.dataset.episodeId=ep.id;line.tabIndex=0;line.setAttribute("aria-label","Drag to reorder "+ep.title);
          line.append(make("span","cr-playlist-item__grip","⠿"),make("span","",ep.title));
          const playOne=make("button","cr-button cr-button--quiet","Play");playOne.type="button";playOne.addEventListener("click",()=>playEpisode(ep));
          const removeEpisode=make("button","cr-button cr-button--quiet","Remove");removeEpisode.type="button";removeEpisode.addEventListener("click",async()=>{removeEpisode.disabled=true;try{const result=await supabase.from("cr_podcast_playlist_items_v5").delete().eq("playlist_id",playlist.id).eq("episode_id",ep.id);if(result.error)throw result.error;status("[data-playlist-status]","Episode removed from playlist.");await renderPlaylists();}catch(e){status("[data-playlist-status]",e.message||"Episode could not be removed.");}finally{removeEpisode.disabled=false;}});
          line.append(playOne,removeEpisode);
          line.addEventListener("dragstart",event=>{dragged=line;event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",ep.id);});
          line.addEventListener("dragover",event=>{event.preventDefault();event.dataTransfer.dropEffect="move";});
          line.addEventListener("drop",async event=>{event.preventDefault();if(!dragged||dragged===line)return;const rect=line.getBoundingClientRect();itemsBox.insertBefore(dragged,event.clientY<rect.top+rect.height/2?line:line.nextSibling);const ordered=[...itemsBox.querySelectorAll("[data-episode-id]")].map(node=>({episode_id:node.dataset.episodeId}));try{await persistPlaylistOrder(playlist.id,ordered);status("[data-playlist-status]","Playlist order saved.");}catch(e){status("[data-playlist-status]",e.message||"Playlist order could not be saved.");await renderPlaylists();}finally{dragged=null;}});
          line.addEventListener("dragend",()=>{dragged=null;});
          itemsBox.append(line);
        }
        if(!items.length)itemsBox.append(make("p","cr-muted","Add published episodes from your listening history or Continue Listening."));
      }catch{itemsBox.append(make("p","cr-muted","Playlist items could not be loaded."));}
      card.append(itemsBox);root.append(card);
    }
    if(!root.children.length)root.append(empty(filter?"No playlists match that search.":"Create your first playlist above. Your playlists start private."));
  }
  const recommendationDismissKey="cr-listener-recommendation-dismissed-v1:"+user.id;
  let dismissedRecommendations=[];try{const parsed=JSON.parse(localStorage.getItem(recommendationDismissKey)||"[]");if(Array.isArray(parsed))dismissedRecommendations=parsed.filter(value=>typeof value==="string").slice(0,200);}catch{}
  const recommendationFeedbackKey="cr-listener-recommendation-feedback-v1:"+user.id;
  let recommendationFeedback={liked:[],disliked:[],moreCategories:[],lessCategories:[],recent:[]};
  try{const stored=JSON.parse(localStorage.getItem(recommendationFeedbackKey)||"{}");if(stored&&typeof stored==="object"&&!Array.isArray(stored)){for(const key of ["liked","disliked","moreCategories","lessCategories"])if(Array.isArray(stored[key]))recommendationFeedback[key]=stored[key].filter(value=>typeof value==="string").slice(-100);if(Array.isArray(stored.recent))recommendationFeedback.recent=stored.recent.filter(item=>item&&typeof item.id==="string").slice(-24);}}catch{}
  const saveRecommendationFeedback=()=>{try{localStorage.setItem(recommendationFeedbackKey,JSON.stringify(recommendationFeedback));}catch{}};
  const recommendationRecent=one("[data-recommendation-recent]");
  function renderRecentRecommendations(){if(!recommendationRecent)return;recommendationRecent.replaceChildren();const recent=recommendationFeedback.recent.slice().reverse().slice(0,6);if(!recent.length){recommendationRecent.append(empty("Your recent suggestions will appear here."));return;}for(const item of recent){const link=make("a","cr-recommendation-recent-link",item.title||"Recommended show");link.href="podcast.html?id="+encodeURIComponent(item.id);const meta=make("span","cr-muted",item.category||"Podcast");const line=make("div","cr-recommendation-recent-item");line.append(link,meta);recommendationRecent.append(line);}}
  function updateRecommendationFeedback(kind,value){const opposite=kind==="liked"?"disliked":kind==="disliked"?"liked":kind==="moreCategories"?"lessCategories":"moreCategories";const list=recommendationFeedback[kind];recommendationFeedback[kind]=list.includes(value)?list.filter(item=>item!==value):[...list,value].slice(-100);recommendationFeedback[opposite]=recommendationFeedback[opposite].filter(item=>item!==value);saveRecommendationFeedback();renderRecommendations();}
  renderRecentRecommendations();
  one("[data-recommendation-reset-feedback]")?.addEventListener("click",()=>{recommendationFeedback={liked:[],disliked:[],moreCategories:[],lessCategories:[],recent:[]};saveRecommendationFeedback();renderRecommendations();status("[data-recommendation-status]","Recommendation feedback was reset. Your topic interests and dismissed list were left unchanged.");});
  one("[data-recommendation-clear-recent]")?.addEventListener("click",()=>{recommendationFeedback.recent=[];saveRecommendationFeedback();renderRecentRecommendations();renderRecommendations();status("[data-recommendation-status]","Your recently recommended history was cleared on this browser.");});
  one("[data-recommendation-clear-interests]")?.addEventListener("click",()=>{if(recommendationInterestInput)recommendationInterestInput.value="";if(prefCategories)prefCategories.value="";preferences={...preferences,categories:[]};savePrefs();renderRecommendations();status("[data-recommendation-status]","Your saved topic interests were cleared on this browser.");});
  const recommendationInterestInput=one("[data-recommendation-interests]");
  if(recommendationInterestInput)recommendationInterestInput.value=(preferences.categories||[]).join(", ");
  one("[data-recommendation-save-interests]")?.addEventListener("click",()=>{const categories=(recommendationInterestInput?.value||"").split(",").map(value=>value.trim()).filter(Boolean).slice(0,12);if(prefCategories)prefCategories.value=categories.join(", ");preferences={...preferences,categories};savePrefs();renderRecommendations();status("[data-recommendation-status]","Your recommendation interests were saved on this device.");});
  one("[data-recommendation-reset-dismissed]")?.addEventListener("click",()=>{dismissedRecommendations=[];try{localStorage.removeItem(recommendationDismissKey);}catch{}renderRecommendations();status("[data-recommendation-status]","Dismissed recommendations have been restored.");});
  let recommendationSearchTerm="";
  let recommendationCategoryFilter="";
  let recommendationSortMode="relevance";
  const recommendationSearch=one("[data-recommendation-search]");
  const recommendationCategory=one("[data-recommendation-category]");
  const recommendationSort=one("[data-recommendation-sort]");
  const recommendationCount=one("[data-recommendation-count]");
  recommendationSearch?.addEventListener("input",()=>{recommendationSearchTerm=recommendationSearch.value.trim().toLocaleLowerCase();renderRecommendations();});
  recommendationCategory?.addEventListener("change",()=>{recommendationCategoryFilter=recommendationCategory.value;renderRecommendations();});
  recommendationSort?.addEventListener("change",()=>{recommendationSortMode=recommendationSort.value;renderRecommendations();});
  async function renderRecommendations(){
    const root=one("[data-recommendation-list]");root.replaceChildren();
    if(prefRecommendations?.checked===false){root.append(empty("Personalized recommendations are turned off in your listening preferences."));return;}
    const followedIds=new Set(follows.map(item=>item.podcast_id));const scores=new Map();const preferredCategories=(preferences.categories||[]).map(value=>value.toLocaleLowerCase());const moreCategories=recommendationFeedback.moreCategories.map(value=>value.toLocaleLowerCase());const lessCategories=recommendationFeedback.lessCategories.map(value=>value.toLocaleLowerCase());const recentIds=new Set(recommendationFeedback.recent.map(item=>item.id));
    for(const item of [...history,...progress]){const ep=episodes.get(item.episode_id);const show=ep&&shows.get(ep.podcast_id);if(show?.category)scores.set(show.category,(scores.get(show.category)||0)+1);}
    const categories=[...scores].sort((a,b)=>b[1]-a[1]).map(item=>item[0]);
    const result=await supabase.from("podcasts").select("id,title,category,description,artwork_url,author_name,status,is_featured").eq("status","published").order("is_featured",{ascending:false}).limit(40);
    if(result.error){root.append(empty("Recommendations are temporarily unavailable. Explore the directory for more shows."));return;}
    const rankingResult=await supabase.from("crp_podcast_rankings").select("podcast_id,plays,completions,follows,score").order("score",{ascending:false}).limit(40);
    const rankingMap=new Map((rankingResult.data||[]).filter(row=>(Number(row.plays)||0)>0||(Number(row.follows)||0)>0||(Number(row.score)||0)>0).map((row,index)=>[row.podcast_id,{rank:index+1,plays:Number(row.plays)||0,follows:Number(row.follows)||0}]));
    const ranked=(result.data||[]).filter(show=>!followedIds.has(show.id)&&!dismissedRecommendations.includes(show.id)).sort((a,b)=>{
      const ai=categories.indexOf(a.category),bi=categories.indexOf(b.category);
      const affinityA=ai<0?0:categories.length-ai,affinityB=bi<0?0:categories.length-bi;
      const rankA=rankingMap.get(a.id)?.rank||999,rankB=rankingMap.get(b.id)?.rank||999;
      const categoryA=(a.category||"").toLocaleLowerCase(),categoryB=(b.category||"").toLocaleLowerCase();
      const preferredA=preferredCategories.some(value=>categoryA.includes(value))?100:0,preferredB=preferredCategories.some(value=>categoryB.includes(value))?100:0;
      const moreA=moreCategories.some(value=>categoryA.includes(value))?80:0,moreB=moreCategories.some(value=>categoryB.includes(value))?80:0;
      const lessA=lessCategories.some(value=>categoryA.includes(value))?-120:0,lessB=lessCategories.some(value=>categoryB.includes(value))?-120:0;
      const feedbackA=(recommendationFeedback.liked.includes(a.id)?140:0)+(recommendationFeedback.disliked.includes(a.id)?-180:0)+moreA+lessA;
      const feedbackB=(recommendationFeedback.liked.includes(b.id)?140:0)+(recommendationFeedback.disliked.includes(b.id)?-180:0)+moreB+lessB;
      const freshnessA=recentIds.has(a.id)?-60:30,freshnessB=recentIds.has(b.id)?-60:30;
      return (feedbackB-feedbackA)||(preferredB-preferredA)||(freshnessB-freshnessA)||(affinityB-affinityA)||(rankA-rankB);
    });
    const collectionRoot=one("[data-discovery-collections]");
    if(collectionRoot){
      const collectionSaveKey="cr-listener-saved-discovery-collections-v1:"+user.id;
      let savedCollections=[];
      try{const parsed=JSON.parse(localStorage.getItem(collectionSaveKey)||"[]");if(Array.isArray(parsed))savedCollections=parsed.filter(value=>typeof value==="string");}catch{}
      const collectionDefinitions=[];
      const makeCollection=(id,title,description,items)=>{
        if(items.length)collectionDefinitions.push({id,title,description,items});
      };
      const byPopularity=(a,b)=>(rankingMap.get(b.id)?.plays||0)-(rankingMap.get(a.id)?.plays||0)||(rankingMap.get(b.id)?.follows||0)-(rankingMap.get(a.id)?.follows||0);
      const preferred=ranked.filter(show=>{
        const category=(show.category||"").toLocaleLowerCase();
        return preferredCategories.some(value=>category.includes(value))||categories.some(value=>value.toLocaleLowerCase()===category);
      });
      const pnwPattern=/\b(tacoma|seattle|washington|pnw|pacific northwest|south sound|pierce county|olympia|everett)\b/i;
      const localVoices=ranked.filter(show=>pnwPattern.test([show.title,show.category,show.description,show.author_name].filter(Boolean).join(" ")));
      const hiddenGems=ranked.filter(show=>{const stats=rankingMap.get(show.id);return !stats||stats.plays<25;});
      makeCollection("new-noteworthy","New & noteworthy","Featured published shows from across CrowRules",ranked.filter(show=>show.is_featured===true));
      makeCollection("network-popular","Popular across the network","Shows with the strongest available listening activity",ranked.filter(show=>rankingMap.has(show.id)).slice().sort(byPopularity));
      makeCollection("your-interests","Picked around your interests","Shows connected to your saved topics and listening activity",preferred);
      makeCollection("pnw-voices","Pacific Northwest voices","Shows mentioning Tacoma, Washington, or the wider PNW",localVoices);
      makeCollection("hidden-gems","Hidden gems","Discover shows with emerging or limited network activity",hiddenGems);
      const customCollectionKey="cr-listener-custom-collections-v1:"+user.id;
      let customCollections=[];
      try{const parsed=JSON.parse(localStorage.getItem(customCollectionKey)||"[]");if(Array.isArray(parsed))customCollections=parsed.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"&&Array.isArray(item.showIds));}catch{}
      const persistCustomCollections=()=>{try{localStorage.setItem(customCollectionKey,JSON.stringify(customCollections));return true;}catch{return false;}};

      const exportAllCollections=()=>{
        const payload={schema:"crowrules-listener-collections",version:1,exportedAt:new Date().toISOString(),collections:customCollections.map(item=>({name:item.name,description:item.description||"",artwork:item.artwork||"crimson",showIds:[...item.showIds]}))};
        const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
        const url=URL.createObjectURL(blob);const anchor=make("a","");anchor.href=url;anchor.download="crowrules-listener-collections-backup.json";anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        status("[data-custom-collection-status]",customCollections.length+" custom collection(s) exported.");
      };
      const normalizeImportedCollections=payload=>{
        let incoming;
        if(payload&&payload.schema==="crowrules-listener-collections"&&payload.version===1&&Array.isArray(payload.collections))incoming=payload.collections;
        else if(payload&&typeof payload==="object"&&typeof payload.name==="string"&&Array.isArray(payload.shows))incoming=[payload];
        else throw new Error("This file is not a supported CrowRules collection export.");
        if(!incoming.length||incoming.length>100)throw new Error("Import must contain between 1 and 100 collections.");
        const normalized=new Map();
        for(const [index,item] of incoming.entries()){
          if(!item||typeof item!=="object"||Array.isArray(item))throw new Error("Collection "+(index+1)+" is not valid.");
          const name=typeof item.name==="string"?item.name.trim():"";
          if(!name||name.length>50)throw new Error("Each collection needs a name of 1–50 characters.");
          const description=typeof item.description==="string"?item.description.trim().slice(0,180):"";
          const artwork=["crimson","gold","ice","raven"].includes(item.artwork)?item.artwork:"crimson";
          const rawIds=Array.isArray(item.showIds)?item.showIds:Array.isArray(item.shows)?item.shows.map(show=>typeof show==="string"?show:show?.id):[];
          if(rawIds.length>500||rawIds.some(id=>typeof id!=="string"||!id.trim()||id.length>128))throw new Error("A collection contains invalid or excessive show identifiers.");
          const showIds=[...new Set(rawIds.map(id=>id.trim()))];
          const key=name.toLocaleLowerCase();
          if(normalized.has(key)){const previous=normalized.get(key);previous.showIds=[...new Set([...previous.showIds,...showIds])];if(!previous.description&&description)previous.description=description;}
          else normalized.set(key,{name,description,artwork,showIds});
        }
        return [...normalized.values()];
      };
      const importForm=one("[data-custom-collection-import-form]");
      if(importForm)importForm.onsubmit=async event=>{
        event.preventDefault();
        const file=importForm.elements.file?.files?.[0];
        if(!file){status("[data-custom-collection-status]","Choose a JSON backup file first.");return;}
        if(file.size>1048576){status("[data-custom-collection-status]","Backup files must be 1 MB or smaller.");return;}
        const submit=importForm.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
        try{
          const payload=JSON.parse(await file.text());
          const incoming=normalizeImportedCollections(payload);
          const mode=importForm.elements.mode?.value==="replace"?"replace":"merge";
          if(mode==="replace"&&!window.confirm("Replace all "+customCollections.length+" current custom collection(s) with "+incoming.length+" imported collection(s)? This cannot be undone."))return;
          const previous=customCollections;
          if(mode==="replace"){
            customCollections=incoming.map(item=>({...item,id:"custom-import-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7),updatedAt:new Date().toISOString()}));
          }else{
            const next=customCollections.map(item=>({...item,showIds:[...item.showIds]}));
            for(const item of incoming){
              const existing=next.find(candidate=>candidate.name.toLocaleLowerCase()===item.name.toLocaleLowerCase());
              if(existing){existing.showIds=[...new Set([...existing.showIds,...item.showIds])];if(item.description)existing.description=item.description;existing.artwork=item.artwork;existing.updatedAt=new Date().toISOString();}
              else next.push({...item,id:"custom-import-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7),updatedAt:new Date().toISOString()});
            }
            customCollections=next;
          }
          if(!persistCustomCollections()){customCollections=previous;throw new Error("Browser storage is unavailable; no imported collections were saved.");}
          importForm.reset();renderSavedCollectionStudio();renderRecommendations();
          status("[data-custom-collection-status]",incoming.length+" collection(s) imported using "+mode+" mode. Duplicate names were merged.");
        }catch(error){status("[data-custom-collection-status]",error instanceof SyntaxError?"The selected file contains invalid JSON.":error.message||"The collection backup could not be imported.");}
        finally{if(submit)submit.disabled=false;}
      };
      one("[data-custom-collection-export-all]")?.addEventListener("click",exportAllCollections);
      const savedStudio=one("[data-saved-collections-studio]");
      const renderSavedCollectionStudio=()=>{
        if(!savedStudio)return;
        savedStudio.replaceChildren();
        const savedHeading=make("h4","","Saved discovery collections");
        savedStudio.append(savedHeading);
        const savedItems=collectionDefinitions.filter(item=>savedCollections.includes(item.id));
        if(!savedItems.length)savedStudio.append(make("p","cr-muted","You have not saved any discovery collections yet."));
        for(const item of savedItems){
          const row=make("div","cr-saved-collection-row");
          const details=make("div","");
          details.append(make("strong","",item.title),make("p","cr-muted",item.items.length+" shows · "+item.description));
          const remove=make("button","cr-button cr-button--quiet","Remove");
          remove.type="button";remove.addEventListener("click",()=>{
            savedCollections=savedCollections.filter(id=>id!==item.id);
            try{localStorage.setItem(collectionSaveKey,JSON.stringify(savedCollections));}catch{}
            renderSavedCollectionStudio();
            const shelfButton=[...collectionRoot.querySelectorAll(".cr-discovery-collection__controls button")].find(button=>button.textContent==="Saved collection");
            if(shelfButton){shelfButton.textContent="Save collection";shelfButton.setAttribute("aria-pressed","false");}
            status("[data-custom-collection-status]","Saved collection removed.");
          });
          row.append(details,remove);savedStudio.append(row);
        }
        const customHeading=make("h4","","Your custom collections");
        savedStudio.append(customHeading);
        if(!customCollections.length)savedStudio.append(make("p","cr-muted","Create a collection above, then add shows from any discovery shelf."));
        const searchTerm=(one("[data-custom-collection-search]")?.value||"").trim().toLocaleLowerCase();
        const filterMode=one("[data-custom-collection-filter]")?.value||"all";
        const sortMode=one("[data-custom-collection-sort]")?.value||"updated";
        let visibleCustom=customCollections.filter(custom=>{
          const names=custom.showIds.map(id=>ranked.find(show=>show.id===id)?.title||"");
          const matches=[custom.name,custom.description||"",...names].join(" ").toLocaleLowerCase().includes(searchTerm);
          const hasShows=custom.showIds.length>0;
          return matches&&(filterMode==="all"||(filterMode==="has-shows"&&hasShows)||(filterMode==="empty"&&!hasShows));
        });
        visibleCustom=visibleCustom.slice().sort((a,b)=>{
          if(sortMode==="name")return a.name.localeCompare(b.name);
          if(sortMode==="count")return b.showIds.length-a.showIds.length||a.name.localeCompare(b.name);
          return (Date.parse(b.updatedAt||"")||0)-(Date.parse(a.updatedAt||"")||0)||a.name.localeCompare(b.name);
        });
        if(!visibleCustom.length)savedStudio.append(make("p","cr-muted",customCollections.length?"No collections match these filters. Try another search or filter.":"Create your first collection above to start organizing shows."));
        for(const custom of visibleCustom){
          const section=make("section","cr-custom-collection");
          const artwork=make("div","cr-custom-collection__artwork","CR");
          artwork.dataset.artwork=["crimson","gold","ice","raven"].includes(custom.artwork)?custom.artwork:"crimson";
          artwork.setAttribute("aria-label",custom.name+" collection artwork");
          const heading=make("div","cr-saved-collection-row");
          heading.append(make("strong","",custom.name));
          const actions=make("div","cr-custom-collection__management-actions");
          const duplicateButton=make("button","cr-button cr-button--quiet","Duplicate");
          duplicateButton.type="button";duplicateButton.addEventListener("click",()=>{
            const base=custom.name+" copy";let name=base;let suffix=2;
            while(customCollections.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase()))name=base+" "+suffix++;
            customCollections.push({...custom,id:"custom-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7),name,showIds:[...custom.showIds],updatedAt:new Date().toISOString()});
            if(!persistCustomCollections()){customCollections.pop();status("[data-custom-collection-status]","Browser storage is unavailable; duplicate was not saved.");return;}
            renderSavedCollectionStudio();status("[data-custom-collection-status]",name+" duplicated.");
          });
          const exportButton=make("button","cr-button cr-button--quiet","Export");
          exportButton.type="button";exportButton.addEventListener("click",()=>{
            const payload={name:custom.name,description:custom.description||"",artwork:custom.artwork||"crimson",exportedAt:new Date().toISOString(),shows:custom.showIds.map(id=>ranked.find(show=>show.id===id)).filter(Boolean).map(show=>({id:show.id,title:show.title||"Untitled show",category:show.category||"",url:new URL("podcast.html?id="+encodeURIComponent(show.id),location.href).href}))};
            const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
            const url=URL.createObjectURL(blob);const anchor=make("a","");anchor.href=url;anchor.download=(custom.name.toLocaleLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"crowrules-collection")+".json";anchor.click();URL.revokeObjectURL(url);
            status("[data-custom-collection-status]",custom.name+" exported as JSON.");
          });
          const deleteButton=make("button","cr-button cr-button--quiet","Delete collection");
          deleteButton.type="button";deleteButton.addEventListener("click",()=>{
            customCollections=customCollections.filter(item=>item.id!==custom.id);persistCustomCollections();renderSavedCollectionStudio();
          });
          actions.append(duplicateButton,exportButton,deleteButton);heading.append(actions);section.append(artwork,heading);
          const description=make("textarea","cr-custom-collection__description");
          description.value=custom.description||"";description.maxLength=180;description.rows=2;
          description.placeholder="Add a short description for this collection";
          description.setAttribute("aria-label","Description for "+custom.name);
          description.addEventListener("change",()=>{custom.description=description.value.trim();custom.updatedAt=new Date().toISOString();persistCustomCollections();});
          const artworkSelect=make("select","cr-custom-collection__artwork-select");
          artworkSelect.setAttribute("aria-label","Artwork style for "+custom.name);
          for(const [value,label] of [["crimson","CrowRules Crimson"],["gold","Pacific Gold"],["ice","Evergreen Ice"],["raven","Raven"]]){const option=make("option","",label);option.value=value;artworkSelect.append(option);}
          artworkSelect.value=artwork.dataset.artwork;
          artworkSelect.addEventListener("change",()=>{custom.artwork=artworkSelect.value;custom.updatedAt=new Date().toISOString();artwork.dataset.artwork=custom.artwork;persistCustomCollections();});
          section.append(description,artworkSelect);
          const selected=custom.showIds.map(id=>ranked.find(show=>show.id===id)).filter(Boolean);
          const toolbar=make("div","cr-custom-collection__toolbar");
          const play=make("button","cr-button cr-button--secondary","Queue collection");
          play.type="button";play.disabled=!selected.length;
          play.addEventListener("click",async()=>{
            play.disabled=true;play.textContent="Loading episodes…";
            try{
              const ids=selected.map(show=>show.id);
              const result=await supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status").in("podcast_id",ids).eq("status","published").not("published_at","is",null).order("published_at",{ascending:false}).limit(Math.min(100,ids.length*3));
              if(result.error)throw result.error;
              const latest=new Map();for(const ep of result.data||[])if(!latest.has(ep.podcast_id))latest.set(ep.podcast_id,ep);
              let added=0;for(const ep of latest.values()){const show=selected.find(item=>item.id===ep.podcast_id);if(show){shows.set(show.id,show);episodes.set(ep.id,ep);if(window.CrowRulesPlayer?.addToQueue(trackFor(ep)))added++;}}
              status("[data-custom-collection-status]",added+" latest episode(s) added to your queue.");
            }catch(error){status("[data-custom-collection-status]",error.message||"Episodes could not be queued.");}
            finally{play.disabled=!selected.length;play.textContent="Queue collection";}
          });
          const share=make("button","cr-button cr-button--quiet","Share…");
          share.type="button";share.addEventListener("click",async()=>{
            const message=[custom.name,custom.description||"",...selected.map(show=>show.title+" — "+new URL("podcast.html?id="+encodeURIComponent(show.id),location.href).href)].filter(Boolean).join("\\n");
            try{if(navigator.share)await navigator.share({title:custom.name,text:message});else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(message);status("[data-custom-collection-status]","Collection details copied. Share only with people you choose.");}else throw new Error("Sharing is not supported in this browser.");}
            catch(error){if(error.name!=="AbortError")status("[data-custom-collection-status]",error.message||"Collection could not be shared.");}
          });
          toolbar.append(play,share);section.append(toolbar);
          const items=make("div","cr-custom-collection__items");
          if(!selected.length)items.append(make("p","cr-muted","No shows added yet."));
          for(const [index,show] of selected.entries()){
            const row=make("div","cr-saved-collection-row");
            const link=make("a","cr-discovery-collection__link",show.title||"Untitled show");link.href="podcast.html?id="+encodeURIComponent(show.id);
            const order=make("div","cr-custom-collection__order");
            for(const [direction,label] of [["up","Move up"],["down","Move down"]]){
              const move=make("button","cr-button cr-button--quiet",direction==="up"?"↑":"↓");move.type="button";move.setAttribute("aria-label",label+" "+(show.title||"show"));
              move.disabled=direction==="up"?index===0:index===selected.length-1;
              move.addEventListener("click",()=>{
                const current=custom.showIds.indexOf(show.id),target=current+(direction==="up"?-1:1);
                if(current<0||target<0||target>=custom.showIds.length)return;
                [custom.showIds[current],custom.showIds[target]]=[custom.showIds[target],custom.showIds[current]];
                persistCustomCollections();renderSavedCollectionStudio();
              });
              order.append(move);
            }
            const remove=make("button","cr-button cr-button--quiet","Remove show");remove.type="button";
            remove.addEventListener("click",()=>{custom.showIds=custom.showIds.filter(id=>id!==show.id);custom.updatedAt=new Date().toISOString();persistCustomCollections();renderSavedCollectionStudio();});
            row.append(link,order,remove);items.append(row);
          }
          section.append(items);savedStudio.append(section);
        }
      };
      one("[data-custom-collection-search]")?.addEventListener("input",renderSavedCollectionStudio);
      one("[data-custom-collection-filter]")?.addEventListener("change",renderSavedCollectionStudio);
      one("[data-custom-collection-sort]")?.addEventListener("change",renderSavedCollectionStudio);
      const createForm=one("[data-custom-collection-form]");
      if(createForm)createForm.onsubmit=event=>{
        event.preventDefault();
        const input=createForm.elements.name;
        const name=String(input?.value||"").trim();
        if(!name){status("[data-custom-collection-status]","Enter a name for your collection.");return;}
        if(customCollections.some(item=>item.name.toLocaleLowerCase()===name.toLocaleLowerCase())){status("[data-custom-collection-status]","A collection with that name already exists.");return;}
        customCollections.push({id:"custom-"+Date.now().toString(36),name,description:"",artwork:"crimson",showIds:[],updatedAt:new Date().toISOString()});
        if(!persistCustomCollections()){customCollections.pop();status("[data-custom-collection-status]","Browser storage is unavailable; collection was not saved.");return;}
        createForm.reset();renderSavedCollectionStudio();renderRecommendations();status("[data-custom-collection-status]","Your custom collection was created.");
      };
      renderSavedCollectionStudio();
      collectionRoot.replaceChildren();
      for(const collection of collectionDefinitions){
        const section=make("section","cr-discovery-collection");
        const heading=make("div","cr-discovery-collection__heading");
        heading.append(make("h4","",collection.title),make("p","cr-muted",collection.description));
        const controls=make("div","cr-discovery-collection__controls");
        const save=make("button","cr-button cr-button--secondary",savedCollections.includes(collection.id)?"Saved collection":"Save collection");
        save.type="button";save.setAttribute("aria-pressed",String(savedCollections.includes(collection.id)));
        save.addEventListener("click",()=>{
          savedCollections=savedCollections.includes(collection.id)?savedCollections.filter(id=>id!==collection.id):[...savedCollections,collection.id];
          try{localStorage.setItem(collectionSaveKey,JSON.stringify(savedCollections));}catch{}
          save.textContent=savedCollections.includes(collection.id)?"Saved collection":"Save collection";
          save.setAttribute("aria-pressed",String(savedCollections.includes(collection.id)));
          renderSavedCollectionStudio();
          status("[data-recommendation-status]",savedCollections.includes(collection.id)?"Collection saved on this browser.":"Collection removed from saved collections.");
        });
        const browse=make("button","cr-button cr-button--quiet","Browse all ("+collection.items.length+")");
        browse.type="button";browse.setAttribute("aria-expanded","false");
        const shelf=make("div","cr-discovery-collection__items");
        const renderItems=()=>{
          shelf.replaceChildren();
          const visible=browse.getAttribute("aria-expanded")==="true"?collection.items:collection.items.slice(0,5);
          for(const show of visible){
            const card=make("article","cr-discovery-collection__card");
            const link=make("a","cr-discovery-collection__link",show.title||"Untitled show");
            link.href="podcast.html?id="+encodeURIComponent(show.id);
            const category=make("span","cr-discovery-collection__tag",show.category||"Podcast");
            const follow=make("button","cr-button cr-button--quiet",follows.some(item=>item.podcast_id===show.id)?"Following":"Follow");
            follow.type="button";follow.disabled=follows.some(item=>item.podcast_id===show.id);
            follow.addEventListener("click",async()=>{follow.disabled=true;follow.textContent="Saving…";await followShow(show.id);});
            card.append(link,category,follow);
            if(customCollections.length){
              const addTo=make("select","cr-custom-collection-add");
              addTo.setAttribute("aria-label","Add "+(show.title||"show")+" to a custom collection");
              const placeholder=make("option","","Add to collection…");placeholder.value="";addTo.append(placeholder);
              for(const custom of customCollections){const option=make("option","",custom.name);option.value=custom.id;addTo.append(option);}
              addTo.addEventListener("change",()=>{
                const target=customCollections.find(item=>item.id===addTo.value);
                if(target&&!target.showIds.includes(show.id)){target.showIds.push(show.id);target.updatedAt=new Date().toISOString();if(persistCustomCollections()){status("[data-custom-collection-status]",(show.title||"Show")+" added to "+target.name+".");renderSavedCollectionStudio();}else{target.showIds.pop();status("[data-custom-collection-status]","Browser storage is unavailable; show was not added.");}}
                addTo.value="";
              });
              card.append(addTo);
            }
            shelf.append(card);
          }
        };
        browse.addEventListener("click",()=>{const expanded=browse.getAttribute("aria-expanded")!=="true";browse.setAttribute("aria-expanded",String(expanded));browse.textContent=(expanded?"Show less":"Browse all")+" ("+collection.items.length+")";renderItems();});
        const queue=make("button","cr-button cr-button--quiet","Queue latest episodes");
        queue.type="button";
        queue.addEventListener("click",async()=>{
          queue.disabled=true;queue.textContent="Loading episodes…";
          try{
            const ids=collection.items.map(show=>show.id);
            const result=await supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at,duration_seconds,audio_url,video_url,thumbnail_url,status").in("podcast_id",ids).eq("status","published").not("published_at","is",null).order("published_at",{ascending:false}).limit(Math.min(100,ids.length*3));
            if(result.error)throw result.error;
            const latest=new Map();for(const ep of result.data||[])if(!latest.has(ep.podcast_id))latest.set(ep.podcast_id,ep);
            let added=0;for(const ep of latest.values()){const show=collection.items.find(item=>item.id===ep.podcast_id);if(show){shows.set(show.id,show);episodes.set(ep.id,ep);if(window.CrowRulesPlayer?.addToQueue(trackFor(ep)))added++;}}
            status("[data-recommendation-status]",added+" latest episode(s) added to your playback queue.");
          }catch(error){status("[data-recommendation-status]",error.message||"Could not load collection episodes.");}
          finally{queue.disabled=false;queue.textContent="Queue latest episodes";}
        });
        controls.append(save,browse,queue);
        section.append(heading,controls,shelf);collectionRoot.append(section);renderItems();
      }
      if(!collectionDefinitions.length)collectionRoot.append(empty("Curated collections will appear as more shows are published and categorized."));
    }
    const categoryNames=[...new Set(ranked.map(show=>(show.category||"Podcast").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    if(recommendationCategory){
      const selected=recommendationCategoryFilter;
      recommendationCategory.replaceChildren(make("option","","All categories"));
      recommendationCategory.options[0].value="";
      for(const name of categoryNames){const option=make("option","",name);option.value=name;recommendationCategory.append(option);}
      recommendationCategory.value=categoryNames.includes(selected)?selected:"";
      recommendationCategoryFilter=recommendationCategory.value;
    }
    let visibleRanked=ranked.filter(show=>{
      const category=(show.category||"Podcast").trim();
      const haystack=[show.title,show.category,show.description,show.author_name].filter(Boolean).join(" ").toLocaleLowerCase();
      return (!recommendationCategoryFilter||category===recommendationCategoryFilter)&&(!recommendationSearchTerm||haystack.includes(recommendationSearchTerm));
    });
    if(recommendationSortMode==="title")visibleRanked.sort((a,b)=>(a.title||"").localeCompare(b.title||""));
    if(recommendationSortMode==="popular")visibleRanked.sort((a,b)=>(rankingMap.get(b.id)?.plays||0)-(rankingMap.get(a.id)?.plays||0)||(rankingMap.get(b.id)?.follows||0)-(rankingMap.get(a.id)?.follows||0));
    if(recommendationCount)recommendationCount.textContent=visibleRanked.length+" matching shows · "+ranked.length+" available";
    if(!visibleRanked.length){root.append(empty(ranked.length?"No shows match those filters. Try another search or category.":"You are following every published show in the current catalog. Nice work."));saveRecommendationFeedback();renderRecentRecommendations();return;}
    for(const show of visibleRanked.slice(0,12)){if(!recommendationFeedback.recent.some(item=>item.id===show.id)){recommendationFeedback.recent=[...recommendationFeedback.recent,{id:show.id,title:show.title,category:show.category||"Podcast",shownAt:new Date().toISOString()}].slice(-24);}const card=make("article","cr-listener-card");card.append(cardArt(show.artwork_url,show.title));const body=make("div","cr-listener-card__body");const title=make("h3","");const link=make("a","",show.title);link.href="podcast.html?id="+encodeURIComponent(show.id);title.append(link);const rank=rankingMap.get(show.id);const rankLabel=rank?"Network ranking #"+rank.rank+" · "+rank.plays+" plays · "+rank.follows+" follows":"";body.append(title,make("p","",show.category||"Podcast"));if(rankLabel)body.append(make("p","cr-muted",rankLabel));body.append(make("p","",show.description||"Discover this show from the CrowRules network."));const showCategory=(show.category||"").toLocaleLowerCase();const reasons=[];if(preferredCategories.some(value=>showCategory.includes(value)))reasons.push("Matches a topic interest you saved");if(moreCategories.some(value=>showCategory.includes(value)))reasons.push("You asked for more shows in this category");if(lessCategories.some(value=>showCategory.includes(value)))reasons.push("You previously asked for fewer similar shows; this result may still appear while the catalog refreshes");if(categories.includes(show.category))reasons.push("Related to your listening activity");if(recommendationFeedback.liked.includes(show.id))reasons.push("You liked this show");if(recommendationFeedback.disliked.includes(show.id))reasons.push("Your feedback is influencing its position");if(rank)reasons.push("Has activity in the CrowRules network rankings");if(!recentIds.has(show.id))reasons.push("A fresh suggestion you have not recently seen");if(!reasons.length)reasons.push("A published show available in the CrowRules directory");const why=make("details","cr-recommendation-why");const summary=make("summary","","Why am I seeing this?");why.append(summary,make("p","cr-muted",reasons.join(" · ")));body.append(why);const actions=make("div","cr-listener-card__actions");const follow=make("button","cr-button cr-button--primary","Follow show");follow.type="button";follow.addEventListener("click",()=>followShow(show.id));actions.append(follow);const like=make("button","cr-button cr-button--secondary",recommendationFeedback.liked.includes(show.id)?"Liked":"Like");like.type="button";like.setAttribute("aria-pressed",String(recommendationFeedback.liked.includes(show.id)));like.addEventListener("click",()=>{updateRecommendationFeedback("liked",show.id);status("[data-recommendation-status]","Thanks — your feedback will influence future suggestions.");});actions.append(like);const more=make("button","cr-button cr-button--quiet","More in "+(show.category||"this topic"));more.type="button";more.addEventListener("click",()=>{if(show.category)updateRecommendationFeedback("moreCategories",show.category);status("[data-recommendation-status]","We will prioritize more shows in this category.");});actions.append(more);const less=make("button","cr-button cr-button--quiet","Fewer like this");less.type="button";less.addEventListener("click",()=>{updateRecommendationFeedback("disliked",show.id);if(show.category)updateRecommendationFeedback("lessCategories",show.category);status("[data-recommendation-status]","We will reduce similar recommendations.");});actions.append(less);const dismiss=make("button","cr-button cr-button--secondary","Not interested");dismiss.type="button";dismiss.addEventListener("click",()=>{dismissedRecommendations=[...dismissedRecommendations,show.id].slice(-200);try{localStorage.setItem(recommendationDismissKey,JSON.stringify(dismissedRecommendations));}catch{}renderRecommendations();status("[data-recommendation-status]","Recommendation dismissed. You can restore dismissed suggestions above.");});actions.append(dismiss);body.append(actions);card.append(body);root.append(card);}
    saveRecommendationFeedback();renderRecentRecommendations();if(!root.children.length)root.append(empty("You are following every published show in the current catalog. Nice work."));
  }
  async function followShow(podcastId){try{const result=await supabase.from("cr_podcast_follows_65").upsert({podcast_id:podcastId,follower_id:user.id},{onConflict:"podcast_id,follower_id"});if(result.error)throw result.error;await refresh();}catch(e){status("[data-playlist-status]",e.message||"Follow could not be saved.");}}
  async function unfollowShow(podcastId){try{const result=await supabase.from("cr_podcast_follows_65").delete().eq("podcast_id",podcastId).eq("follower_id",user.id);if(result.error)throw result.error;await refresh();}catch(e){status("[data-playlist-status]",e.message||"Could not unfollow show.");}}
  function renderProfile(){
    const form=one("[data-profile-form]");if(!form)return;
    form.elements.display_name.value=profile?.display_name||"";form.elements.handle.value=profile?.handle||"";form.elements.bio.value=profile?.bio||"";form.elements.is_public.checked=profile?.is_public===true;
    const local=(()=>{try{return JSON.parse(localStorage.getItem("cr-listener-profile-display-v1:"+user.id)||"{}");}catch{return {};}})();
    const accent=["crimson","gold","ice"].includes(local.accent)?local.accent:"crimson";
    const accentSelect=form.querySelector("[data-profile-accent]");if(accentSelect)accentSelect.value=accent;
    const preview=one("[data-profile-preview]");if(preview){preview.dataset.accent=accent;one("[data-profile-preview-name]").textContent=profile?.display_name||"Your listener name";one("[data-profile-preview-handle]").textContent=profile?.handle?"@"+profile.handle:"@your_handle";one("[data-profile-preview-bio]").textContent=profile?.bio||"Add a short introduction to your profile.";}
    const publicLink=form.querySelector("[data-profile-public-link]");if(publicLink){publicLink.hidden=!(profile?.is_public&&profile?.handle);publicLink.href="listener-profile.html?handle="+encodeURIComponent(profile.handle||"");}
  }
  function renderAll(){renderStats();renderInsights();renderAchievements();renderContinue();renderFollowing();loadEpisodeAlertState();renderEpisodeAlerts();renderFollowingActivity();renderHistory();renderSaved();renderProfile();renderPlaylists();renderRecommendations();}
  one("[data-episode-alerts-read]")?.addEventListener("click",markEpisodeAlertsRead);
  one("[data-alert-archive-filter]")?.addEventListener("change",renderEpisodeAlertArchive);
  one("[data-alert-archive-search]")?.addEventListener("input",renderEpisodeAlertArchive);
  one("[data-alert-archive-sort]")?.addEventListener("change",renderEpisodeAlertArchive);
  one("[data-alert-archive-retention]")?.addEventListener("change",event=>{const value=Number(event.currentTarget.value);if(![30,60,100].includes(value))return;episodeAlertRetentionLimit=value;episodeAlertArchive=episodeAlertArchive.slice(-value);try{persistEpisodeAlertState();renderEpisodeAlerts();status("[data-alert-archive-status]","Alert history retention updated. Older alerts beyond this limit were removed.");}catch{status("[data-alert-archive-status]","Browser storage is unavailable; retention could not be saved.");}});
  one("[data-alert-archive-clear-read]")?.addEventListener("click",()=>{const before=episodeAlertArchive.length;episodeAlertArchive=episodeAlertArchive.filter(item=>!item.isRead);try{persistEpisodeAlertState();renderEpisodeAlerts();status("[data-alert-archive-status]",(before-episodeAlertArchive.length)+" read alerts cleared from this browser.");}catch{status("[data-alert-archive-status]","Browser storage is unavailable; read alerts could not be cleared.");}});
  one("[data-alert-archive-list]")?.addEventListener("click",event=>{const button=event.target.closest("[data-alert-archive-toggle]");if(button)updateEpisodeAlertReadState(button.dataset.alertArchiveToggle,button.dataset.alertArchiveRead==="true");});
  one("[data-pref-episode-alerts]")?.addEventListener("change",saveNotificationPreferences);
  one("[data-pref-following-activity]")?.addEventListener("change",saveNotificationPreferences);one("[data-pref-notifications-paused]")?.addEventListener("change",saveNotificationPreferences);
  one("[data-listener-goal-save]")?.addEventListener("click",()=>{const input=one("[data-listener-goal-minutes]"),minutes=Math.round(Number(input?.value)||120);if(minutes<15||minutes>2000){status("[data-listener-goal-status]","Choose a goal between 15 and 2,000 minutes.");return;}try{localStorage.setItem(goalKey(),JSON.stringify({minutes}));status("[data-listener-goal-status]","Your weekly listening goal was saved on this browser.");renderAchievements();}catch{status("[data-listener-goal-status]","Browser storage is unavailable; the goal could not be saved.");}});
  one("[data-saved-filter]")?.addEventListener("input",renderSaved);
  one("[data-saved-sort]")?.addEventListener("change",renderSaved);
  one("[data-playlist-filter]")?.addEventListener("input",()=>renderPlaylists());
  one("[data-playlist-sort]")?.addEventListener("change",()=>renderPlaylists());
  one("[data-profile-accent]")?.addEventListener("change",event=>{
    try{localStorage.setItem("cr-listener-profile-display-v1:"+user.id,JSON.stringify({accent:event.target.value}));renderProfile();status("[data-profile-status]","Your profile accent was saved on this browser.");}
    catch{status("[data-profile-status]","Browser storage is unavailable; the accent could not be saved.");}
  });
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

}
