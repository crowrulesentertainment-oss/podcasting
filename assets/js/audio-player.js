/* Shared public episode player. Playback URLs are memory-only and never persisted. */
const dock=document.querySelector("[data-audio-dock]");
if(dock){
 const audio=dock.querySelector("audio"),title=dock.querySelector("[data-player-title]"),status=dock.querySelector("[data-player-status]");
 const play=dock.querySelector("[data-player-play]"),close=dock.querySelector("[data-player-close]"),seek=dock.querySelector("[data-player-seek]");
 const current=dock.querySelector("[data-player-current]"),duration=dock.querySelector("[data-player-duration]");
 const back=dock.querySelector("[data-player-back]"),forward=dock.querySelector("[data-player-forward]");
 const fmt=value=>{if(!Number.isFinite(value)||value<0)return "00:00";const total=Math.floor(value),hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60),seconds=total%60;return hours?`${hours}:${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`:`${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`;};
 const render=()=>{play.textContent=audio.paused?"Play":"Pause";play.setAttribute("aria-label",audio.paused?"Play episode":"Pause episode");current.textContent=fmt(audio.currentTime);duration.textContent=fmt(audio.duration);seek.value=audio.duration?String(audio.currentTime/audio.duration*100):"0";status.textContent=audio.error?"Playback unavailable":audio.paused?(audio.currentTime>0?"Paused":"Ready"):"Now playing";};
 ["timeupdate","play","pause","loadedmetadata","durationchange","error","waiting","canplay"].forEach(name=>audio.addEventListener(name,render));
 audio.addEventListener("ended",()=>{render();window.dispatchEvent(new CustomEvent("cr:player-ended"));});
 play.addEventListener("click",()=>audio.paused?audio.play().catch(render):audio.pause());
 seek.addEventListener("input",()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number(seek.value)/100*audio.duration;});
 back?.addEventListener("click",()=>{audio.currentTime=Math.max(0,(audio.currentTime||0)-15);});
 forward?.addEventListener("click",()=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,audio.currentTime+30);});
 close.addEventListener("click",()=>{audio.pause();audio.removeAttribute("src");audio.load();title.textContent="Nothing playing";dock.hidden=true;render();});
 window.addEventListener("cr:play-public-episode",event=>{
  const item=event.detail||{};if(!item.url||!/^https:\/\//i.test(item.url))return;
  audio.src=item.url;title.textContent=item.title||"CrowRules Podcasting";dock.hidden=false;render();audio.play().catch(()=>{status.textContent="Press Play to start listening";render();});
 });
 render();
}
