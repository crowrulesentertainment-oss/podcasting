(() => {
 const menuButton=document.getElementById("menuToggle"),nav=document.getElementById("mainNav");
 menuButton?.addEventListener("click",()=>{const open=nav.classList.toggle("open");menuButton.setAttribute("aria-expanded",String(open))});
 const audio=document.getElementById("globalAudio"),dock=document.getElementById("audioDock");if(!audio||!dock)return;
 const $=id=>document.getElementById(id),playButton=$("audioPlay"),seek=$("audioSeek"),title=$("dockTitle"),show=$("dockShow"),current=$("audioTime"),duration=$("audioDuration");
 const fmt=n=>Number.isFinite(n)?new Date(n*1000).toISOString().slice(14,19):"00:00";
 const read=()=>{try{return JSON.parse(localStorage.getItem("crListen:current")||"null")}catch{return null}};
 const save=()=>{if(!audio.currentSrc)return;const isPrivate=audio.dataset.privateMedia==="true";const t={src:isPrivate?"":audio.currentSrc,privateMedia:isPrivate,title:title.textContent,show:show.textContent,episodeId:audio.dataset.episodeId||"",podcastId:audio.dataset.podcastId||"",artwork:audio.dataset.artwork||"",time:audio.currentTime||0};localStorage.setItem("crListen:current",JSON.stringify(t))};
 const render=()=>{current.textContent=fmt(audio.currentTime);duration.textContent=fmt(audio.duration);seek.value=audio.duration?String(audio.currentTime/audio.duration*100):"0";playButton.textContent=audio.paused?"▶":"Ⅱ"};
 const start=async(data,autoplay=true)=>{
  if(!data)return;
  if(data.privateMedia){
   if(!window.crResolvePlayback){window.addEventListener("cr:resolve-ready",()=>start(data,autoplay),{once:true});return}
   try{const resolved=await window.crResolvePlayback(data.episodeId);data={...data,src:resolved.url}}
   catch(e){console.warn("Secure episode playback unavailable:",e);return}
  }
  if(!data.src)return;
  if(!(Number(data.time)>0)&&window.crGetResumePosition&&data.episodeId){
   try{data={...data,time:await window.crGetResumePosition(data.episodeId)}}
   catch(e){console.info("Cloud resume position unavailable.",e)}
  }
  const next=new URL(data.src,location.href).href;
  const sameEpisode=audio.dataset.episodeId===String(data.episodeId||"");
  const sameSource=audio.src===next;
  audio.dataset.episodeId=data.episodeId||"";
  audio.dataset.podcastId=data.podcastId||"";
  audio.dataset.artwork=data.artwork||"";
  audio.dataset.privateMedia=String(!!data.privateMedia);
  audio.dataset.title=data.title||"Now playing";
  audio.dataset.show=data.show||"CrowRules Podcasting";
  if(!sameSource){
   audio.src=data.src;
   audio.addEventListener("loadedmetadata",function restore(){
    audio.removeEventListener("loadedmetadata",restore);
    if(Number(data.time)>0&&Number.isFinite(audio.duration))audio.currentTime=Math.min(Number(data.time),Math.max(0,audio.duration-1));
    else audio.currentTime=0;
    render();save();
   },{once:true});
  }else if(Number(data.time)>0&&Number.isFinite(audio.duration)){
   audio.currentTime=Math.min(Number(data.time),Math.max(0,audio.duration-1));
  }else if(!sameEpisode){
   audio.currentTime=0;
  }
  title.textContent=data.title||"Now playing";
  show.textContent=data.show||"CrowRules Podcasting";
  const art=dock.querySelector(".dock-art");
  if(art){art.replaceChildren();if(data.artwork){const img=document.createElement("img");img.src=data.artwork;img.alt="";art.append(img)}else{art.textContent="CR"}}
  dock.hidden=false;
  if(autoplay){try{await audio.play()}catch(e){console.info("Press play to resume audio.",e)}}
  render();save();
 };
 window.addEventListener("cr:play",e=>start(e.detail,true));
 playButton?.addEventListener("click",()=>audio.paused?audio.play().catch(console.warn):audio.pause());
 seek?.addEventListener("input",()=>{if(audio.duration)audio.currentTime=Number(seek.value)/100*audio.duration});
 ["timeupdate","play","pause","loadedmetadata"].forEach(name=>audio.addEventListener(name,()=>{render();save()}));audio.addEventListener("ended",()=>{const q=(()=>{try{return JSON.parse(localStorage.getItem("crListen:queue")||"[]")}catch{return[]}})();if(q.length){const next=q.shift();localStorage.setItem("crListen:queue",JSON.stringify(q));start({src:next.audio_url||"",privateMedia:!!next.privateMedia,title:next.title,show:next.show,episodeId:next.id,podcastId:next.podcast_id,artwork:next.artwork},true)}else{render();save()}});
 $("dockClose")?.addEventListener("click",()=>{audio.pause();audio.removeAttribute("src");audio.load();dock.hidden=true;localStorage.removeItem("crListen:current")});
 const saved=read();if(saved){dock.hidden=false;start(saved,false)}
})();