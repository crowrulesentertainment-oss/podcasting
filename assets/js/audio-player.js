/* Shared CrowRules media player. Supabase supplies public metadata and approved playback URLs. */
const dock=document.querySelector("[data-media-dock]");
if(dock){
 const audio=dock.querySelector("[data-player-audio]"),video=dock.querySelector("[data-player-video]");
 const embed=dock.querySelector("[data-player-embed]");
 const title=dock.querySelector("[data-player-title]"),status=dock.querySelector("[data-player-status]");
 const kind=dock.querySelector("[data-media-kind]"),play=dock.querySelector("[data-player-play]");
 const close=dock.querySelector("[data-player-close]"),seek=dock.querySelector("[data-player-seek]");
 const current=dock.querySelector("[data-player-current]"),duration=dock.querySelector("[data-player-duration]");
 const back=dock.querySelector("[data-player-back]"),forward=dock.querySelector("[data-player-forward]");
 const next=dock.querySelector("[data-player-next]"),speed=dock.querySelector("[data-player-speed]");
 const volume=dock.querySelector("[data-player-volume]"),videoWrap=dock.querySelector("[data-player-video-wrap]");
 const queuePanel=dock.querySelector("[data-player-queue]"),queueToggle=dock.querySelector("[data-player-queue-toggle]");
 const queueCount=dock.querySelector("[data-player-queue-count]");
 let active=audio,mode="audio",embedMode=false,queue=[],queueIndex=-1;
 const fmt=value=>{if(!Number.isFinite(value)||value<0)return "00:00";const total=Math.floor(value),hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60),seconds=total%60;return hours?hours+":"+String(minutes).padStart(2,"0")+":"+String(seconds).padStart(2,"0"):String(minutes).padStart(2,"0")+":"+String(seconds).padStart(2,"0");};
 const validUrl=value=>{try{const u=new URL(value);return u.protocol==="https:"?u:null;}catch{return null;}};
 const youtubeId=value=>{
  const u=validUrl(value);if(!u)return null;
  let id="";
  if(u.hostname==="youtu.be")id=u.pathname.split("/").filter(Boolean)[0]||"";
  else if(["youtube.com","www.youtube.com","m.youtube.com","youtube-nocookie.com","www.youtube-nocookie.com"].includes(u.hostname)){
   if(u.pathname==="/watch")id=u.searchParams.get("v")||"";
   else if(/^\/(embed|shorts|live)\//.test(u.pathname))id=u.pathname.split("/")[2]||"";
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id)?id:null;
 };
 const directVideo=value=>{
  const u=validUrl(value);return u&&/\.(mp4|m4v|webm|mov)$/i.test(u.pathname)?u.href:null;
 };
 const render=()=>{
  const isPlaying=!embedMode&&!active.paused;
  play.hidden=embedMode;seek.hidden=embedMode;
  back.hidden=mode==="video"||embedMode;forward.hidden=mode==="video"||embedMode;
  speed.closest("label").hidden=embedMode;volume.closest("label").hidden=embedMode;
  current.textContent=embedMode?"—:—":fmt(active.currentTime);
  duration.textContent=embedMode?"—:—":fmt(active.duration);
  if(!embedMode)seek.value=active.duration?String(active.currentTime/active.duration*100):"0";
  status.textContent=embedMode?"YouTube video · use the video controls":active.error?"Playback unavailable":active.paused?(active.currentTime>0?"Paused":"Ready"):mode==="video"?"Video playing":"Now playing";
  kind.textContent=mode==="video"?"NOW WATCHING":"NOW LISTENING";
  videoWrap.hidden=mode!=="video";
  video.hidden=embedMode;embed.hidden=!embedMode;
  queueCount.textContent=String(queue.length);
 };
 const renderQueue=()=>{
  queuePanel.replaceChildren();
  queue.forEach((item,index)=>{
   const li=document.createElement("li"),button=document.createElement("button");
   button.type="button";button.textContent=(index===queueIndex?"▶ ":"")+item.title;
   button.setAttribute("aria-current",index===queueIndex?"true":"false");
   button.addEventListener("click",()=>playItem(item,index));li.append(button);queuePanel.append(li);
  });
  queueCount.textContent=String(queue.length);
 };
 function playItem(item,index=-1){
  const parsed=validUrl(item?.url);if(!parsed)return;
  const isVideo=item.type==="video"||item.kind==="video";
  audio.pause();video.pause();embed.removeAttribute("src");embedMode=false;
  active=isVideo?video:audio;mode=isVideo?"video":"audio";
  if(isVideo){
   const id=youtubeId(parsed.href);
   if(id){
    embedMode=true;video.removeAttribute("src");video.load();
    embed.src="https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&playsinline=1&rel=0";
   }else{
    const source=directVideo(parsed.href);if(!source)return;
    video.src=source;
    const poster=validUrl(item.poster);if(poster)video.poster=poster.href;else video.removeAttribute("poster");
   }
  }else{
   video.removeAttribute("src");video.load();audio.src=parsed.href;
  }
  queueIndex=index;title.textContent=String(item.title||"CrowRules Podcasting").slice(0,180);
  dock.hidden=false;render();renderQueue();
  if(!embedMode)active.play().catch(()=>{status.textContent="Press Play to start";render();});
 }
 function enqueue(items){for(const item of Array.isArray(items)?items:[]){if(validUrl(item?.url))queue.push({...item,title:String(item.title||"Untitled media").slice(0,180)});}renderQueue();}
 function playNext(){if(queueIndex+1<queue.length)playItem(queue[queueIndex+1],queueIndex+1);else{if(!embedMode)active.pause();render();}}
 [audio,video].forEach(media=>{
  ["timeupdate","play","pause","loadedmetadata","durationchange","error","waiting","canplay"].forEach(name=>media.addEventListener(name,render));
  media.addEventListener("ended",()=>{render();window.dispatchEvent(new CustomEvent("cr:player-ended"));playNext();});
 });
 play.addEventListener("click",()=>active.paused?active.play().catch(render):active.pause());
 seek.addEventListener("input",()=>{if(Number.isFinite(active.duration))active.currentTime=Number(seek.value)/100*active.duration;});
 back.addEventListener("click",()=>{active.currentTime=Math.max(0,(active.currentTime||0)-15);});
 forward.addEventListener("click",()=>{if(Number.isFinite(active.duration))active.currentTime=Math.min(active.duration,active.currentTime+30);});
 next.addEventListener("click",playNext);
 speed.addEventListener("change",()=>{audio.playbackRate=video.playbackRate=Number(speed.value);});
 volume.addEventListener("input",()=>{audio.volume=video.volume=Number(volume.value);});
 queueToggle.addEventListener("click",()=>{const open=queuePanel.hidden;queuePanel.hidden=!open;queueToggle.setAttribute("aria-expanded",String(open));});
 close.addEventListener("click",()=>{audio.pause();video.pause();audio.removeAttribute("src");video.removeAttribute("src");embed.removeAttribute("src");video.load();audio.load();queue=[];queueIndex=-1;embedMode=false;queuePanel.hidden=true;queueToggle.setAttribute("aria-expanded","false");title.textContent="Nothing playing";dock.hidden=true;renderQueue();render();});
 window.addEventListener("cr:play-public-episode",event=>{const item=event.detail||{};if(item.url)playItem({...item,type:"audio"});});
 window.addEventListener("cr:play-public-video",event=>{const item=event.detail||{};if(item.url)playItem({...item,type:"video"});});
 window.addEventListener("cr:media-queue",event=>enqueue(event.detail?.items||event.detail));
 window.CrowRulesMediaPlayer=Object.freeze({
  playAudio:item=>playItem({...item,type:"audio"}),
  playVideo:item=>playItem({...item,type:"video"}),
  addToQueue:items=>enqueue(items),
  clearQueue:()=>{queue=[];queueIndex=-1;renderQueue();}
 });
 renderQueue();render();
}
