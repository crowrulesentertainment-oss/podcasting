(() => {
 const audio=document.getElementById("globalAudio"),dock=document.getElementById("audioDock");
 if(!audio||!dock)return;
 const controls=dock.querySelector(".dock-controls");if(!controls)return;
 const extras=document.createElement("div");extras.className="dock-extras";extras.innerHTML='<button type="button" data-skip="-15" aria-label="Back 15 seconds">↶ 15</button><button type="button" data-skip="15" aria-label="Forward 15 seconds">15 ↷</button><label class="dock-speed-label">Speed <select id="audioSpeed" aria-label="Playback speed"><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label>';
 controls.insertAdjacentElement("afterend",extras);
 const speed=document.getElementById("audioSpeed");
 let saved=localStorage.getItem("crListen:speed")||"1";
 if(!["0.75","1","1.25","1.5","1.75","2"].includes(saved))saved="1";
 speed.value=saved;audio.playbackRate=Number(saved);
 speed.addEventListener("change",()=>{audio.playbackRate=Number(speed.value);localStorage.setItem("crListen:speed",speed.value)});
 extras.addEventListener("click",event=>{const btn=event.target.closest("[data-skip]");if(!btn||!Number.isFinite(audio.duration))return;audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+Number(btn.dataset.skip)))});
 audio.addEventListener("loadedmetadata",()=>{audio.playbackRate=Number(speed.value)||1});
})();