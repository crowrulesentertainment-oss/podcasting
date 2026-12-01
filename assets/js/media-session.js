/* CrowRules Podcasting — Media Session integration for supported browsers.
   Connects the existing site audio player to lock-screen, headset and OS controls. */
(()=>{
 const $=(s,r=document)=>r.querySelector(s);
 let audio=null,metaKey="",handlersInstalled=false;
 const player=()=>$(".player");
 function metadata(){
  const root=player();
  const title=$(".player-meta b",root)?.textContent?.trim()||document.title||"CrowRules Podcasting";
  const artist=$(".player-meta small",root)?.textContent?.trim()||"CrowRules Podcasting";
  const artwork=$(".player-meta img",root)?.src||"https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png";
  const key=[title,artist,artwork].join("|");
  if(key===metaKey)return;metaKey=key;
  if("mediaSession" in navigator && "MediaMetadata" in window){
   navigator.mediaSession.metadata=new MediaMetadata({title,artist,album:"CrowRules Podcasting",artwork:[{src:artwork,sizes:"512x512",type:"image/png"}]});
  }
 }
 function sync(){
  if(!audio||!("mediaSession" in navigator))return;
  metadata();
  try{navigator.mediaSession.playbackState=audio.paused?"paused":"playing";}catch{}
  if(Number.isFinite(audio.duration)&&audio.duration>0){try{navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:audio.playbackRate||1,position:Math.min(audio.currentTime,audio.duration)});}catch{}}
 }
 function bind(el){
  if(!el||el.dataset.crMediaSessionBound)return;
  el.dataset.crMediaSessionBound="1";audio=el;metadata();
  ["play","pause","ended","loadedmetadata","durationchange","timeupdate","ratechange","seeked"].forEach(type=>el.addEventListener(type,sync,{passive:true}));
  el.addEventListener("play",()=>{metadata();sync();},{passive:true});sync();
 }
 function discover(){
  const root=player();if(!root)return;
  const candidate=$("audio",root)||$("audio");if(candidate)bind(candidate);
  if("mediaSession" in navigator && audio && !handlersInstalled){
   handlersInstalled=true;
   const actions={
    play:()=>{if(audio){audio.play().catch(()=>{});}},
    pause:()=>{audio?.pause();},
    seekbackward:d=>{if(audio)audio.currentTime=Math.max(0,audio.currentTime-(d.seekOffset||15));},
    seekforward:d=>{if(audio)audio.currentTime=Math.min(audio.duration||Infinity,audio.currentTime+(d.seekOffset||30));},
    seekto:d=>{if(audio&&Number.isFinite(d.seekTime))audio.currentTime=d.seekTime;}
   };
   Object.entries(actions).forEach(([name,handler])=>{try{navigator.mediaSession.setActionHandler(name,handler);}catch{}});
  }
 }
 const observer=new MutationObserver(()=>{discover();metadata();});
 observer.observe(document.body,{childList:true,subtree:true,characterData:true});
 discover();document.addEventListener("click",()=>{discover();metadata();},{capture:true,passive:true});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)sync();});
})();
