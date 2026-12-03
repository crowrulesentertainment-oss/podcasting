(() => {
"use strict";
const db=window.crSupabase,params=new URLSearchParams(location.search),festivalId=params.get("id"),eventId=params.get("event"),room=document.querySelector("#remoteStudioRoom"),ops=document.querySelector("#opsContent");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const el=id=>document.getElementById(id),say=(id,s)=>{const n=el(id);if(n)n.textContent=s};
let user,festival,event,staff=[],role="",owner=false,channel,localStream,joined=false,peers=new Map(),streams=new Map(),selected=null,statsTimer;
const canDirect=()=>owner||["director","producer"].includes(role);
function operationsShortcut(){
 if(!ops)return;const observer=new MutationObserver(()=>{const sel=ops.querySelector("#opsEventSelect");if(!sel)return;
  if(!ops.querySelector("#remoteRoomShortcut")){const box=document.createElement("section");box.id="remoteRoomShortcut";box.className="ops-panel";box.innerHTML='<span class="ops-kicker">PHASE 5.55 · REMOTE PRODUCTION</span><h2>Virtual Studio Network</h2><p class="ops-meta">Invite assigned hosts, presenters and filmmakers into a private browser camera room. The director can preview a contributor and coordinate the crew.</p><a id="remoteRoomShortcutLink" class="ops-btn primary">Open remote production room</a>';ops.append(box);}
  const link=ops.querySelector("#remoteRoomShortcutLink");const set=()=>link.href="documentary-festival-remote.html?id="+encodeURIComponent(params.get("id")||"")+"&event="+encodeURIComponent(sel.value||"");set();sel.addEventListener("change",set);observer.disconnect();
 });observer.observe(ops,{childList:true,subtree:true});
}
function renderShell(){
 room.innerHTML='<section class="remote-hero"><span class="remote-kicker">CROWRULES DOCUMENTARY FESTIVAL · PHASE 5.55</span><h1>Remote Production Room</h1><p id="remoteEventTitle">Connecting…</p><div class="remote-actions"><span id="remoteStatus" class="remote-pill">Connecting</span><button id="remoteJoin" class="remote-btn primary">Join with camera & microphone</button><button id="remoteLeave" class="remote-btn" disabled>Leave room</button></div></section><div class="remote-grid"><section class="remote-panel"><h2>Your contribution</h2><video id="remoteLocal" autoplay muted playsinline></video><div class="remote-actions"><button id="remoteMic" class="remote-btn" disabled>Mute microphone</button><button id="remoteCam" class="remote-btn" disabled>Turn camera off</button><label class="remote-check"><input id="remoteAudioOnly" type="checkbox"> Join audio only</label></div><p id="remoteLocalHealth" class="remote-muted">Camera and microphone remain off until you join.</p></section><section class="remote-panel"><h2>Director’s selected feed</h2><video id="remoteProgram" autoplay playsinline></video><p id="remoteProgramLabel" class="remote-muted">No guest feed selected.</p><p class="remote-muted">This is the director’s browser preview. Add a compatible capture/relay workflow before treating it as an OBS program input.</p></section></div><section class="remote-panel"><div class="remote-heading"><h2>Connected contributors</h2><span id="remoteCount" class="remote-pill">0 online</span></div><div id="remoteParticipants" class="remote-participants"></div></section><section class="remote-panel"><h2>Production coordination</h2><div id="remoteDirectorControls" class="remote-actions" hidden><button id="remoteStandby" class="remote-btn primary">Send “stand by”</button><button id="remoteGoLive" class="remote-btn">Send “you are live”</button><button id="remoteClearTake" class="remote-btn">Clear selected feed</button></div><p id="remoteDirectorNote" class="remote-muted">Director announcements appear here.</p><div id="remoteCoordination" aria-live="polite"></div></section>';
 el("remoteJoin").onclick=join;el("remoteLeave").onclick=leave;el("remoteMic").onclick=()=>toggle("audio",el("remoteMic"));el("remoteCam").onclick=()=>toggle("video",el("remoteCam"));
 el("remoteStandby").onclick=()=>announce("Stand by — prepare for your contribution.");el("remoteGoLive").onclick=()=>announce("You are live — begin your contribution.");el("remoteClearTake").onclick=()=>take(null);
}
async function init(){
 if(!room||!db||!festivalId||!eventId){if(room)room.textContent="Open this room from a scheduled festival event.";return}
 renderShell();user=(await db.auth.getUser()).data?.user;if(!user){say("remoteStatus","Sign in required");say("remoteEventTitle","Sign in to your CrowRules account, then reopen this room.");el("remoteJoin").disabled=true;return}
 const f=await db.from("podcast_documentary_festivals").select("id,title,created_by").eq("id",festivalId).maybeSingle();if(f.error||!f.data){say("remoteStatus","Festival unavailable");return}festival=f.data;owner=festival.created_by===user.id;
 const [s,e]=await Promise.all([db.from("podcast_documentary_festival_staff").select("user_id,role,display_name").eq("festival_id",festivalId),db.from("podcast_documentary_festival_schedule").select("id,title,festival_id").eq("id",eventId).eq("festival_id",festivalId).maybeSingle()]);
 staff=s.data||[];const me=staff.find(x=>x.user_id===user.id);role=me?.role||"";if(!owner&&!me){say("remoteStatus","Not authorized");say("remoteEventTitle","Only assigned festival crew can enter this private room.");el("remoteJoin").disabled=true;return}
 if(!e.data){say("remoteStatus","Event unavailable");return}event=e.data;say("remoteEventTitle",festival.title+" · "+event.title+" · "+(me?.display_name||user.email||"Festival director"));el("remoteDirectorControls").hidden=!canDirect();
 let sr=await db.from("podcast_documentary_festival_remote_sessions").select("id,status").eq("schedule_id",eventId).maybeSingle();
 if(!sr.data&&canDirect()){sr=await db.from("podcast_documentary_festival_remote_sessions").insert({festival_id:festivalId,schedule_id:eventId,created_by:user.id,status:"waiting"}).select("id,status").single();}
 await connect();
}
async function connect(){
 channel=db.channel("festival-remote:"+eventId,{config:{private:true,presence:{key:user.id}}})
 .on("broadcast",{event:"signal"},({payload})=>onSignal(payload))
 .on("broadcast",{event:"take"},({payload})=>applyTake(payload))
 .on("broadcast",{event:"coordination"},({payload})=>{if(payload?.from!==user.id){const p=document.createElement("p");p.textContent=payload.message||"Production update";el("remoteCoordination").prepend(p);}})
 .on("presence",{event:"sync"},renderPresence)
 .on("presence",{event:"join"},()=>{renderPresence();if(joined)discoverPeers();})
 .on("presence",{event:"leave"},renderPresence);
 channel.subscribe(async status=>{if(status==="SUBSCRIBED"){await channel.track(presencePayload());say("remoteStatus","Private crew room connected");renderPresence();}else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")say("remoteStatus","Realtime authorization failed or timed out.");});
}
function presencePayload(){return {user_id:user.id,role:role||"director",display_name:staff.find(x=>x.user_id===user.id)?.display_name||user.email||"Crew member",camera:!!localStream?.getVideoTracks().some(t=>t.enabled),audio:!!localStream?.getAudioTracks().some(t=>t.enabled),joined_at:new Date().toISOString()};}
async function join(){
 el("remoteJoin").disabled=true;
 try{const audioOnly=el("remoteAudioOnly").checked;localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:audioOnly?false:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30,max:30}}});
 el("remoteLocal").srcObject=localStream;el("remoteLocal").hidden=audioOnly;joined=true;el("remoteLeave").disabled=false;el("remoteMic").disabled=false;el("remoteCam").disabled=audioOnly;
 if(canDirect())await db.from("podcast_documentary_festival_remote_sessions").update({status:"live",updated_at:new Date().toISOString()}).eq("schedule_id",eventId);
 say("remoteStatus",audioOnly?"Audio contribution connected":"Camera and microphone connected");say("remoteLocalHealth",audioOnly?"Audio-only contribution active.":"Your camera and microphone are shared with assigned crew in this private room.");
 await channel.track(presencePayload());await discoverPeers();statsTimer=setInterval(updateStats,2500);
 }catch(e){say("remoteLocalHealth",e.message||"Camera/microphone permission was denied.");el("remoteJoin").disabled=false;}
}
async function discoverPeers(){const ids=[...new Set(Object.values(channel.presenceState()).flat().map(x=>x.user_id).filter(x=>x&&x!==user.id))].sort();for(const id of ids){if(peers.size>=6)break;if(user.id.localeCompare(id)<0)await makeOffer(id);}}
function pcFor(id){
 if(peers.has(id))return peers.get(id);const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
 localStream?.getTracks().forEach(t=>pc.addTrack(t,localStream));
 pc.onicecandidate=e=>{if(e.candidate)sendSignal(id,"ice",e.candidate.toJSON());};
 pc.ontrack=e=>{let stream=streams.get(id);if(!stream){stream=new MediaStream();streams.set(id,stream);}if(!stream.getTracks().some(t=>t.id===e.track.id))stream.addTrack(e.track);if(selected===id)el("remoteProgram").srcObject=stream;renderPresence();};
 pc.onconnectionstatechange=()=>{const n=el("health-"+id);if(n)n.textContent="Connection: "+pc.connectionState;};peers.set(id,pc);return pc;
}
async function makeOffer(id){if(peers.size>=6||peers.has(id))return;try{const pc=pcFor(id),offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal(id,"offer",pc.localDescription);}catch(e){console.warn(e);}}
async function sendSignal(to,kind,data){await channel.send({type:"broadcast",event:"signal",payload:{from:user.id,to,kind,data}});}
async function onSignal(p){if(!p||p.to!==user.id||p.from===user.id)return;try{let pc=peers.get(p.from);if(p.kind==="offer"){if(!joined||peers.size>=6)return;pc=pcFor(p.from);await pc.setRemoteDescription(new RTCSessionDescription(p.data));const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendSignal(p.from,"answer",pc.localDescription);}else if(p.kind==="answer"&&pc)await pc.setRemoteDescription(new RTCSessionDescription(p.data));else if(p.kind==="ice"&&pc&&p.data)await pc.addIceCandidate(new RTCIceCandidate(p.data));}catch(e){console.warn("Remote signaling error",e);}}
function renderPresence(){
 const all=Object.values(channel.presenceState()).flat(),users=new Map();all.forEach(x=>{if(x.user_id)users.set(x.user_id,x);});say("remoteCount",users.size+" online");
 const list=el("remoteParticipants");list.innerHTML="";if(!users.size){list.textContent="No contributors connected.";return}
 users.forEach(p=>{const card=document.createElement("article");card.className="remote-person";const h=document.createElement("strong");h.textContent=p.display_name||p.role||"Crew member";const meta=document.createElement("p");meta.className="remote-muted";meta.textContent=(p.role||"crew")+" · "+(p.camera?"Camera on":"Camera off")+" · "+(p.audio?"Mic on":"Mic off");card.append(h,meta);const v=document.createElement("video");v.autoplay=true;v.playsInline=true;v.muted=true;v.className="remote-thumb";if(streams.has(p.user_id))v.srcObject=streams.get(p.user_id);card.append(v);const health=document.createElement("p");health.id="health-"+p.user_id;health.className="remote-health";health.textContent=peers.has(p.user_id)?"Connection: "+peers.get(p.user_id).connectionState:"Waiting for media";card.append(health);
 if(canDirect()&&p.user_id!==user.id){const b=document.createElement("button");b.className="remote-btn";b.textContent=selected===p.user_id?"On studio preview":"Take to studio preview";b.onclick=()=>take(p.user_id);card.append(b);}list.append(card);});
}
function take(id){if(!canDirect())return;selected=id||null;const stream=id?streams.get(id):null;el("remoteProgram").srcObject=stream||null;say("remoteProgramLabel",stream?"Selected contributor: "+(staff.find(x=>x.user_id===id)?.display_name||"Remote crew"):"No guest feed selected.");channel.send({type:"broadcast",event:"take",payload:{from:user.id,user_id:selected}});renderPresence();}
function applyTake(p){selected=p?.user_id||null;const stream=selected?streams.get(selected):null;el("remoteProgram").srcObject=stream||null;say("remoteProgramLabel",stream?"Director selected a remote contributor for studio preview.":"Director cleared the selected feed.");}
function announce(message){if(!canDirect())return;channel.send({type:"broadcast",event:"coordination",payload:{from:user.id,message}});say("remoteDirectorNote",message);}
function toggle(kind,button){const t=localStream?.getTracks().find(x=>x.kind===kind);if(!t)return;t.enabled=!t.enabled;button.textContent=kind==="audio"?(t.enabled?"Mute microphone":"Unmute microphone"):(t.enabled?"Turn camera off":"Turn camera on");channel.track(presencePayload());}
async function updateStats(){for(const [id,pc] of peers){try{const stats=await pc.getStats();let r;stats.forEach(x=>{if(x.type==="inbound-rtp"&&!x.isRemote&&(x.kind==="video"||x.mediaType==="video"))r=x;});const n=el("health-"+id);if(n&&r){const lost=r.packetsLost||0,got=r.packetsReceived||0;n.textContent="Video "+(r.frameWidth||"—")+"×"+(r.frameHeight||"—")+" · "+(got+lost?Math.round(lost/(got+lost)*100):0)+"% packet loss";}}catch{}}}
async function leave(){clearInterval(statsTimer);statsTimer=null;for(const pc of peers.values())pc.close();peers.clear();streams.clear();localStream?.getTracks().forEach(t=>t.stop());localStream=null;joined=false;await channel?.untrack();if(canDirect())await db.from("podcast_documentary_festival_remote_sessions").update({status:"waiting",updated_at:new Date().toISOString()}).eq("schedule_id",eventId);el("remoteLocal").srcObject=null;el("remoteProgram").srcObject=null;el("remoteJoin").disabled=false;el("remoteLeave").disabled=true;el("remoteMic").disabled=true;el("remoteCam").disabled=true;say("remoteStatus","You left the room");say("remoteLocalHealth","Camera and microphone are off.");renderPresence();}
window.addEventListener("beforeunload",()=>{if(channel)db.removeChannel(channel);for(const pc of peers.values())pc.close();localStream?.getTracks().forEach(t=>t.stop());});
if(room)init();else operationsShortcut();
})();