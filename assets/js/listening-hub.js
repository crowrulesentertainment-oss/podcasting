/* CrowRules Podcasting — Phase 2.2 Listening Hub.
   Additive controller for the existing site audio element; no player replacement. */
(()=>{"use strict";
 const KEY="cr-listening-v1",HISTORY="cr-listening-history-v1",RESUME="cr-listening-resume-v1";
 const $=(s,r=document)=>r.querySelector(s);
 let audio=null,timer=null,remaining=0,ui=null;
 const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))||f}catch{return f}};
 const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
 let state=read(KEY,{queue:[],index:-1,rate:1});
 if(!Array.isArray(state.queue))state={queue:[],index:-1,rate:1};
 let history=read(HISTORY,[]);
 const clean=s=>(s||"").replace(/\s+/g," ").trim();
 function trackFromAudio(el){
  const root=el.closest(".player")||document;
  const title=clean($(".player-meta b",root)?.textContent)||clean(document.title)||"Podcast episode";
  const artist=clean($(".player-meta small",root)?.textContent)||"CrowRules Podcasting";
  const artwork=$(".player-meta img",root)?.src||"https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png";
  return {src:el.currentSrc||el.src||"",title,artist,artwork,duration:Number.isFinite(el.duration)?el.duration:0,addedAt:Date.now()};
 }
 function save(){write(KEY,state);render();window.dispatchEvent(new CustomEvent("cr-listening-queue-changed"))}
 function record(t){if(!t.src)return;history=[t,...history.filter(x=>x.src!==t.src)].slice(0,50);write(HISTORY,history);render()}
 function current(){return state.queue[state.index]||null}
 function ensureUI(){
  if(ui)return;
  const style=document.createElement("style");style.textContent=`
  .cr-listen-launch{position:fixed;right:14px;bottom:calc(82px + env(safe-area-inset-bottom));z-index:130;border:1px solid #b88b45;background:#111;color:#fff;border-radius:999px;padding:10px 14px;font:700 12px system-ui;box-shadow:0 5px 22px #0009}
  .cr-listen-panel{position:fixed;z-index:131;right:12px;bottom:calc(132px + env(safe-area-inset-bottom));width:min(390px,calc(100vw - 24px));max-height:min(70vh,620px);overflow:auto;background:#101014;color:#f7f7f7;border:1px solid #6e512b;border-radius:18px;padding:14px;box-shadow:0 18px 60px #000c;font:13px/1.4 system-ui}
  .cr-listen-panel[hidden]{display:none}.cr-listen-head,.cr-listen-row,.cr-listen-controls{display:flex;align-items:center;gap:8px;justify-content:space-between}
  .cr-listen-head strong{font-size:15px}.cr-listen-panel button,.cr-listen-panel select{background:#24242b;color:#fff;border:1px solid #444;border-radius:9px;padding:8px 10px;font:inherit}
  .cr-listen-current{display:flex;gap:10px;align-items:center;margin:13px 0;padding:10px;background:#1a1a20;border-radius:12px}
  .cr-listen-current img{width:52px;height:52px;object-fit:cover;border-radius:8px}.cr-listen-current div{min-width:0}.cr-listen-current b,.cr-listen-current small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cr-listen-current small{color:#aaa}
  .cr-listen-controls{justify-content:flex-start;flex-wrap:wrap}.cr-listen-section{margin-top:16px}.cr-listen-section h4{margin:0 0 8px;color:#e8bd69}.cr-listen-item{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #ffffff16}.cr-listen-item span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cr-listen-empty{color:#aaa;padding:8px 0}
  .cr-listen-mini{position:fixed;left:10px;right:10px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:104;display:none;align-items:center;gap:9px;padding:8px 10px;background:#17171df2;color:#fff;border:1px solid #ffffff24;border-radius:12px;box-shadow:0 6px 24px #0008;font:12px system-ui}
  .cr-listen-mini.visible{display:flex}.cr-listen-mini img{width:34px;height:34px;border-radius:6px;object-fit:cover}.cr-listen-mini .cr-mini-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cr-listen-mini button{background:#292930;color:#fff;border:0;border-radius:8px;padding:8px}
  @media(min-width:761px){.cr-listen-launch{bottom:22px}.cr-listen-panel{bottom:78px}.cr-listen-mini{left:auto;right:14px;bottom:14px;width:360px}}
  `;document.head.append(style);
  const launch=document.createElement("button");launch.className="cr-listen-launch";launch.textContent="♫ Listening";launch.type="button";
  const panel=document.createElement("section");panel.className="cr-listen-panel";panel.hidden=true;panel.setAttribute("aria-label","Listening queue");
  const mini=document.createElement("div");mini.className="cr-listen-mini";
  document.body.append(launch,panel,mini);ui={launch,panel,mini};
  launch.addEventListener("click",()=>{panel.hidden=!panel.hidden;render()});
  panel.addEventListener("click",e=>{const b=e.target.closest("button[data-action]");if(!b)return;act(b.dataset.action,Number(b.dataset.index))});
  mini.addEventListener("click",e=>{const b=e.target.closest("button[data-action]");if(b)act(b.dataset.action)});
 }
 function render(){
  if(!ui)return;
  const t=current(),playing=!!audio&&!audio.paused;
  ui.launch.textContent="♫ Listening"+(state.queue.length?" · "+state.queue.length:"");
  ui.mini.classList.toggle("visible",!!t||!!audio&&!audio.paused);
  ui.mini.innerHTML=t?'<img alt="" src="'+esc(t.artwork)+'"><span class="cr-mini-title">'+esc(t.title)+'</span><button data-action="toggle">'+(playing?"Ⅱ":"▶")+'</button><button data-action="open">Queue</button>':"";
  if(!t&&!audio){ui.panel.innerHTML='<div class="cr-listen-head"><strong>Listening Hub</strong><button data-action="close">×</button></div><p class="cr-listen-empty">Start playing an episode to build your queue and history.</p>';return}
  const queue=state.queue.map((q,i)=>'<div class="cr-listen-item"><span>'+ (i===state.index?"▶ ":"")+esc(q.title)+'</span><button data-action="play" data-index="'+i+'">Play</button><button data-action="remove" data-index="'+i+'">×</button></div>').join("");
  const recent=history.slice(0,8).map((q,i)=>'<div class="cr-listen-item"><span>'+esc(q.title)+'</span><button data-action="history" data-index="'+i+'">Play</button></div>').join("");
  const sleep=remaining?Math.ceil(remaining/60000)+" min":"Off";
  ui.panel.innerHTML='<div class="cr-listen-head"><strong>Listening Hub</strong><button data-action="close">Close</button></div>'+
   (t?'<div class="cr-listen-current"><img src="'+esc(t.artwork)+'" alt=""><div><b>'+esc(t.title)+'</b><small>'+esc(t.artist)+'</small></div></div>':'')+
   '<div class="cr-listen-controls"><button data-action="toggle">'+(playing?"Pause":"Play")+'</button><button data-action="previous">Previous</button><button data-action="next">Next</button><button data-action="add">＋ Add current</button>'+
   '<label>Speed <select data-action="rate"><option>0.75</option><option>1</option><option>1.25</option><option>1.5</option><option>1.75</option><option>2</option></select></label></div>'+
   '<div class="cr-listen-section"><h4>Sleep timer · '+sleep+'</h4><div class="cr-listen-controls"><button data-action="sleep" data-index="15">15 min</button><button data-action="sleep" data-index="30">30 min</button><button data-action="sleep" data-index="45">45 min</button><button data-action="sleep" data-index="60">60 min</button><button data-action="sleep" data-index="0">Off</button></div></div>'+
   '<div class="cr-listen-section"><h4>Up next</h4>'+(queue||'<div class="cr-listen-empty">Your queue is empty. Add the episode currently playing.</div>')+'</div>'+
   '<div class="cr-listen-section"><h4>Recently played</h4>'+(recent||'<div class="cr-listen-empty">Your listening history will appear here on this device.</div>')+'</div>';
  const select=$('select[data-action="rate"]',ui.panel);if(select)select.value=String(state.rate||1);
  select?.addEventListener("change",()=>{state.rate=Number(select.value);if(audio)audio.playbackRate=state.rate;save()});
 }
 function esc(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
 function playIndex(i){const q=state.queue[i];if(!q||!audio)return;state.index=i;audio.src=q.src;audio.playbackRate=state.rate||1;audio.play().then(()=>record(q)).catch(()=>{});save()}
 function act(a,i){
  if(a==="close"){ui.panel.hidden=true;return}
  if(a==="open"){ui.panel.hidden=false;render();return}
  if(a==="toggle"){if(audio?.paused)audio.play().catch(()=>{});else audio?.pause();return}
  if(a==="add"){const t=audio&&trackFromAudio(audio);if(t?.src){let i=state.queue.findIndex(x=>x.src===t.src);if(i<0){state.queue.push(t);i=state.queue.length-1}state.index=i;save()}return}
  if(a==="next"){if(state.index+1<state.queue.length)playIndex(state.index+1);return}
  if(a==="previous"){if(audio&&audio.currentTime>5){audio.currentTime=0;return}if(state.index>0)playIndex(state.index-1);return}
  if(a==="play"){playIndex(i);return}
  if(a==="remove"){state.queue.splice(i,1);if(i<state.index)state.index--;else if(i===state.index)state.index=Math.min(state.index,state.queue.length-1);save();return}
  if(a==="history"){const q=history[i];if(q){if(!audio)return;state.queue.push(q);playIndex(state.queue.length-1)}return}
  if(a==="sleep"){clearTimeout(timer);remaining=0;if(i>0){remaining=i*60000;timer=setTimeout(()=>{audio?.pause();remaining=0;render()},remaining)}render()}
 }
 function bind(el){
  if(!el||el.dataset.crListeningHubBound)return;
  el.dataset.crListeningHubBound="1";audio=el;audio.playbackRate=state.rate||1;
  const initial=trackFromAudio(el);if(initial.src){let found=state.queue.findIndex(x=>x.src===initial.src);if(found<0){state.queue.push(initial);found=state.queue.length-1}if(state.index<0)state.index=found;record(initial)}
  let resume=null;try{resume=JSON.parse(sessionStorage.getItem(RESUME)||"null")}catch{}
  if(resume?.src&&!el.currentSrc&&!el.src){el.src=resume.src;el.addEventListener("loadedmetadata",()=>{if(Number.isFinite(resume.time))el.currentTime=resume.time;if(resume.playing)el.play().catch(()=>{})},{once:true})}
  ["play","pause","ended","loadedmetadata","timeupdate","ratechange"].forEach(ev=>el.addEventListener(ev,()=>{
   try{sessionStorage.setItem(RESUME,JSON.stringify({src:el.currentSrc||el.src,time:el.currentTime||0,playing:!el.paused,updatedAt:Date.now()}))}catch{}
   const t=trackFromAudio(el);
   if(ev==="play"&&t.src){const q=current();if(!q||q.src!==t.src){state.queue.push(t);state.index=state.queue.length-1;save()}record(t)}
   if(ev==="ended"&&state.index+1<state.queue.length)playIndex(state.index+1);
   render();
  }));
  render();
 }
 function discover(){ensureUI();const el=$(".player audio")||$("audio");if(el)bind(el);render()}
 const obs=new MutationObserver(discover);obs.observe(document.documentElement,{childList:true,subtree:true});
 discover();window.addEventListener("storage",e=>{if(e.key===KEY){state=read(KEY,state);render()}});
 window.addEventListener("pagehide",()=>{if(audio){try{sessionStorage.setItem(RESUME,JSON.stringify({src:audio.currentSrc||audio.src,time:audio.currentTime||0,playing:!audio.paused,updatedAt:Date.now()}))}catch{}}});
})();

