(() => {
 const menuButton=document.getElementById("menuToggle"),nav=document.getElementById("mainNav");
 menuButton?.addEventListener("click",()=>{const open=nav.classList.toggle("open");menuButton.setAttribute("aria-expanded",String(open))});
 const audio=document.getElementById("globalAudio"),dock=document.getElementById("audioDock");if(!audio||!dock)return;
 const $=id=>document.getElementById(id),playButton=$("audioPlay"),seek=$("audioSeek"),title=$("dockTitle"),show=$("dockShow"),current=$("audioTime"),duration=$("audioDuration");
 const fmt=n=>Number.isFinite(n)?new Date(n*1000).toISOString().slice(14,19):"00:00";
 const read=()=>{try{return JSON.parse(localStorage.getItem("crListen:current")||"null")}catch{return null}};
 const save=()=>{if(!audio.currentSrc)return;const t={src:audio.currentSrc,title:title.textContent,show:show.textContent,episodeId:audio.dataset.episodeId||"",podcastId:audio.dataset.podcastId||"",artwork:audio.dataset.artwork||"",time:audio.currentTime||0};localStorage.setItem("crListen:current",JSON.stringify(t))};
 const render=()=>{current.textContent=fmt(audio.currentTime);duration.textContent=fmt(audio.duration);seek.value=audio.duration?String(audio.currentTime/audio.duration*100):"0";playButton.textContent=audio.paused?"▶":"Ⅱ"};
 const start=async(data,autoplay=true)=>{if(!data?.src)return;const next=new URL(data.src,location.href).href;if(audio.src!==next){audio.src=data.src;audio.dataset.episodeId=data.episodeId||"";audio.dataset.podcastId=data.podcastId||"";audio.dataset.artwork=data.artwork||"";audio.dataset.title=data.title||"Now playing";audio.dataset.show=data.show||"CrowRules Podcasting";audio.addEventListener("loadedmetadata",function restore(){audio.removeEventListener("loadedmetadata",restore);if(data.time>0&&Number.isFinite(audio.duration))audio.currentTime=Math.min(data.time,Math.max(0,audio.duration-1));render()},{once:true})}title.textContent=data.title||"Now playing";show.textContent=data.show||"CrowRules Podcasting";dock.hidden=false;if(autoplay){try{await audio.play()}catch(e){console.info("Press play to resume audio.",e)}}render();save()};
 window.addEventListener("cr:play",e=>start(e.detail,true));
 playButton?.addEventListener("click",()=>audio.paused?audio.play().catch(console.warn):audio.pause());
 seek?.addEventListener("input",()=>{if(audio.duration)audio.currentTime=Number(seek.value)/100*audio.duration});
 ["timeupdate","play","pause","loadedmetadata"].forEach(name=>audio.addEventListener(name,()=>{render();save()}));audio.addEventListener("ended",()=>{const q=(()=>{try{return JSON.parse(localStorage.getItem("crListen:queue")||"[]")}catch{return[]}})();if(q.length){const next=q.shift();localStorage.setItem("crListen:queue",JSON.stringify(q));start({src:next.audio_url,title:next.title,show:next.show,episodeId:next.id,podcastId:next.podcast_id,artwork:next.artwork},true)}else{render();save()}});
 $("dockClose")?.addEventListener("click",()=>{audio.pause();audio.removeAttribute("src");audio.load();dock.hidden=true;localStorage.removeItem("crListen:current")});
 const saved=read();if(saved){dock.hidden=false;start(saved,false)}
})();