/* Persistent player shell. Private-media authorization is intentionally not implemented here. */
const dock=document.querySelector("[data-audio-dock]");
if(dock){
 const audio=dock.querySelector("audio"),title=dock.querySelector("[data-player-title]"),status=dock.querySelector("[data-player-status]");
 const play=dock.querySelector("[data-player-play]"),close=dock.querySelector("[data-player-close]"),seek=dock.querySelector("[data-player-seek]");
 const current=dock.querySelector("[data-player-current]"),duration=dock.querySelector("[data-player-duration]");
 const fmt=value=>{if(!Number.isFinite(value)||value<0)return "00:00";const total=Math.floor(value),hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60),seconds=total%60;return hours?`${hours}:${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`:`${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`;};
 const render=()=>{play.textContent=audio.paused?"Play":"Pause";current.textContent=fmt(audio.currentTime);duration.textContent=fmt(audio.duration);seek.value=audio.duration?String(audio.currentTime/audio.duration*100):"0";status.textContent=audio.error?"Playback unavailable":(audio.paused?"Ready":"Now playing");};
 ["timeupdate","play","pause","loadedmetadata","error"].forEach(name=>audio.addEventListener(name,render));
 audio.addEventListener("ended",()=>window.dispatchEvent(new CustomEvent("cr:player-ended")));
 play.addEventListener("click",()=>audio.paused?audio.play().catch(render):audio.pause());
 seek.addEventListener("input",()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number(seek.value)/100*audio.duration;});
 close.addEventListener("click",()=>{audio.pause();audio.removeAttribute("src");audio.load();dock.hidden=true;});
 window.addEventListener("cr:play-public-episode",event=>{
  const item=event.detail||{};if(!item.url||!/^https:\/\//i.test(item.url))return;
  audio.src=item.url;title.textContent=item.title||"CrowRules Podcasting";dock.hidden=false;audio.play().catch(render);
 });
 render();
}
