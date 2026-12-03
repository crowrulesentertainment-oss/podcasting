(() => {
"use strict";
const db=window.crSupabase,params=new URLSearchParams(location.search),festivalId=params.get("id"),eventId=params.get("event"),roomKey=params.get("room")||"production",room=document.querySelector("#remoteStudioRoom"),ops=document.querySelector("#opsContent");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const el=id=>document.getElementById(id),say=(id,s)=>{const n=el(id);if(n)n.textContent=s};
let user,festival,event,staff=[],role="",owner=false,channel,stateChannel,localStream,joined=false,peers=new Map(),streams=new Map(),selected=null,statsTimer,pendingIce=new Map(),iceServers=[{urls:"stun:stun.l.google.com:19302"}],icePolicy="all",obsSocket=null,obsPending=new Map(),obsSeq=0,obsScenes=[],reconnectTimers=new Map(),retryCounts=new Map();
const canDirect=()=>owner||["director","producer","stage_manager"].includes(role);
function operationsShortcut(){
 if(!ops)return;
 const observer=new MutationObserver(refresh);
 function refresh(){
  const sel=ops.querySelector("#opsEventSelect");if(!sel)return;
  if(!ops.querySelector("#remoteRoomShortcut")){
   const box=document.createElement("section");box.id="remoteRoomShortcut";box.className="ops-panel";
   box.innerHTML='<span class="ops-kicker">PHASE 5.56 · REMOTE PRODUCTION</span><h2>Virtual Studio Network</h2><p class="ops-meta">Open the private room matching each crew role. Access is checked again by Supabase before anyone can join.</p><div class="ops-row"><a data-remote-room="production" class="ops-btn primary">Production</a><a data-remote-room="hosts" class="ops-btn">Hosts</a><a data-remote-room="presenters" class="ops-btn">Presenters</a><a data-remote-room="filmmakers" class="ops-btn">Filmmaker interviews</a></div>';
   ops.append(box);
  }
  const set=()=>ops.querySelectorAll("[data-remote-room]").forEach(a=>a.href="documentary-festival-remote.html?id="+encodeURIComponent(params.get("id")||"")+"&event="+encodeURIComponent(sel.value||"")+"&room="+encodeURIComponent(a.dataset.remoteRoom));
  set();sel.addEventListener("change",set);observer.disconnect();
 }
 observer.observe(ops,{childList:true,subtree:true});refresh();
}
function renderShell(){
 room.innerHTML='<section class="remote-hero"><span class="remote-kicker">CROWRULES DOCUMENTARY FESTIVAL · PHASE 5.56</span><h1>Remote Production Room</h1><p id="remoteEventTitle">Connecting…</p><div class="remote-actions"><label>Room <select id="remoteRoomType"><option value="production">Production</option><option value="hosts">Hosts</option><option value="presenters">Presenters</option><option value="filmmakers">Filmmaker interviews</option></select></label><span id="remoteStatus" class="remote-pill">Connecting</span><button id="remoteJoin" class="remote-btn primary">Join with camera & microphone</button><button id="remoteLeave" class="remote-btn" disabled>Leave room</button></div></section><div class="remote-grid"><section class="remote-panel"><h2>Your contribution</h2><video id="remoteLocal" autoplay muted playsinline></video><div class="remote-actions"><button id="remoteMic" class="remote-btn" disabled>Mute microphone</button><button id="remoteCam" class="remote-btn" disabled>Turn camera off</button><label class="remote-check"><input id="remoteAudioOnly" type="checkbox"> Join audio only</label></div><p id="remoteLocalHealth" class="remote-muted">Camera and microphone remain off until you join.</p></section><section class="remote-panel"><h2>Director’s selected feed</h2><video id="remoteProgram" autoplay playsinline></video><p id="remoteProgramLabel" class="remote-muted">No guest feed selected.</p><p class="remote-muted">The director preview can be relayed into OBS through the dedicated browser-source bridge below.</p></section></div><section class="remote-panel" id="remoteReliabilityPanel"><h2>Connection reliability · ICE / TURN</h2><p class="remote-muted">STUN is enabled by default. Add TURN credentials from your chosen provider for restrictive networks. Credentials remain in this tab only and are never saved to Supabase.</p><label>TURN server URLs (comma-separated)<input id="remoteTurnUrls" placeholder="turn:turn.example.com:3478?transport=udp, turns:turn.example.com:5349?transport=tcp"></label><div class="remote-grid"><label>TURN username<input id="remoteTurnUser" autocomplete="off"></label><label>TURN credential<input id="remoteTurnCredential" type="password" autocomplete="off"></label></div><div class="remote-actions"><label>ICE policy <select id="remoteIcePolicy"><option value="all">All routes (recommended)</option><option value="relay">TURN relay only (diagnostic)</option></select></label><button id="remoteApplyIce" class="remote-btn primary">Apply ICE settings & reconnect</button><button id="remoteRetryAll" class="remote-btn">Retry failed connections</button></div><p id="remoteIceStatus" class="remote-muted">Using Google STUN only. TURN provider credentials are not configured.</p></section><section class="remote-panel" id="remoteObsBridgePanel"><h2>OBS remote program bridge</h2><p class="remote-muted">Creates a browser source in OBS that joins this private room and displays the director-selected guest. The short-lived access token is placed in the URL fragment, not sent to the web server. Treat the generated URL like a password.</p><div class="remote-grid"><label>OBS WebSocket address<input id="remoteObsAddress" value="ws://127.0.0.1:4455"></label><label>OBS WebSocket password<input id="remoteObsPassword" type="password" autocomplete="off"></label></div><div class="remote-actions"><button id="remoteObsConnect" class="remote-btn">Connect OBS</button><label>OBS scene <select id="remoteObsScene"><option value="">Connect to OBS first</option></select></label><button id="remoteObsCreate" class="remote-btn primary" disabled>Create / refresh program source</button></div><p id="remoteObsStatus" class="remote-muted">OBS bridge disconnected.</p><p id="remoteObsLinkStatus" class="remote-muted">The browser source will be named CrowRules Remote Program.</p></section><section class="remote-panel"><div class="remote-heading"><h2>Connected contributors</h2><span id="remoteCount" class="remote-pill">0 online</span></div><div id="remoteParticipants" class="remote-participants"></div></section><section class="remote-panel"><h2>Production coordination</h2><div id="remoteDirectorControls" class="remote-actions" hidden><button id="remoteStandby" class="remote-btn primary">Send “stand by”</button><button id="remoteGoLive" class="remote-btn">Send “you are live”</button><button id="remoteClearTake" class="remote-btn">Clear selected feed</button></div><p id="remoteShowState" class="remote-muted">Loading shared show status…</p><p id="remoteDirectorNote" class="remote-muted">Director announcements appear here.</p><div id="remoteCoordination" aria-live="polite"></div><div id="remoteBannedList" class="remote-muted"></div></section>';
 el("remoteJoin").onclick=join;el("remoteLeave").onclick=leave;el("remoteMic").onclick=()=>toggle("audio",el("remoteMic"));el("remoteCam").onclick=()=>toggle("video",el("remoteCam"));
 el("remoteStandby").onclick=()=>announce("Stand by — prepare for your contribution.");el("remoteGoLive").onclick=()=>announce("You are live — begin your contribution.");el("remoteClearTake").onclick=()=>take(null);el("remoteApplyIce").onclick=applyIceSettings;el("remoteRetryAll").onclick=restartAllPeers;el("remoteObsConnect").onclick=connectRemoteObs;el("remoteObsCreate").onclick=createObsProgramSource;
}
async function init(){
 if(!room||!db||!festivalId||!eventId){if(room)room.textContent="Open this room from a scheduled festival event.";return}
 renderShell();user=(await db.auth.getUser()).data?.user;if(!user){say("remoteStatus","Sign in required");say("remoteEventTitle","Sign in to your CrowRules account, then reopen this room.");el("remoteJoin").disabled=true;return}
 const f=await db.from("podcast_documentary_festivals").select("id,title,created_by").eq("id",festivalId).maybeSingle();if(f.error||!f.data){say("remoteStatus","Festival unavailable");return}festival=f.data;owner=festival.created_by===user.id;
 const [s,e]=await Promise.all([db.from("podcast_documentary_festival_staff").select("user_id,role,display_name").eq("festival_id",festivalId),db.from("podcast_documentary_festival_schedule").select("id,title,festival_id").eq("id",eventId).eq("festival_id",festivalId).maybeSingle()]);
 staff=s.data||[];const me=staff.find(x=>x.user_id===user.id);role=me?.role||"";if(!owner&&!me){say("remoteStatus","Not authorized");say("remoteEventTitle","Only assigned festival crew can enter this private room.");el("remoteJoin").disabled=true;return}const managers=["director","producer","stage_manager"];const allowed=owner?["production","hosts","presenters","filmmakers"]:managers.includes(role)?["production","hosts","presenters","filmmakers"]:role==="host"?["hosts"]:role==="presenter"?["presenters"]:role==="filmmaker"?["filmmakers"]:[];if(!allowed.includes(roomKey)){say("remoteStatus","Room access denied");say("remoteEventTitle","Your assigned role does not have access to this production room.");el("remoteJoin").disabled=true;return}el("remoteRoomType").innerHTML=allowed.map(x=>"<option value=\""+x+"\">"+({production:"Production",hosts:"Hosts",presenters:"Presenters",filmmakers:"Filmmaker interviews"}[x])+"</option>").join("");el("remoteRoomType").value=roomKey;el("remoteRoomType").onchange=()=>{const next=new URL(location.href);next.searchParams.set("room",el("remoteRoomType").value);location.href=next.href};
 if(!e.data){say("remoteStatus","Event unavailable");return}event=e.data; if(!canDirect()){const ban=await db.from("podcast_documentary_festival_remote_bans").select("id,reason").eq("schedule_id",eventId).eq("user_id",user.id).maybeSingle();if(ban.data){say("remoteStatus","Access revoked");say("remoteEventTitle","You have been removed from this remote production room.");el("remoteJoin").disabled=true;return;}}say("remoteEventTitle",festival.title+" · "+event.title+" · "+roomKey.replaceAll("_"," ")+" room · "+(me?.display_name||user.email||"Festival director"));el("remoteDirectorControls").hidden=!canDirect();
 let sr=await db.from("podcast_documentary_festival_remote_sessions").select("id,status").eq("schedule_id",eventId).maybeSingle();
 if(!sr.data&&canDirect()){sr=await db.from("podcast_documentary_festival_remote_sessions").insert({festival_id:festivalId,schedule_id:eventId,created_by:user.id,status:"waiting"}).select("id,status").single();}
 await connect();
}
async function connect(){
 await db.realtime.setAuth();
 channel=db.channel("festival-remote:"+eventId+":"+roomKey,{config:{private:true,presence:{key:user.id}}})
 .on("broadcast",{event:"signal"},({payload})=>onSignal(payload))
 .on("broadcast",{event:"take"},({payload})=>applyTake(payload))
 .on("broadcast",{event:"coordination"},({payload})=>{if(payload?.from!==user.id){const p=document.createElement("p");p.textContent=payload.message||"Production update";el("remoteCoordination").prepend(p);}}).on("broadcast",{event:"moderation"},({payload})=>handleModeration(payload))
 .on("presence",{event:"sync"},()=>{renderPresence();if(joined)discoverPeers();})
 .on("presence",{event:"join"},()=>{renderPresence();if(joined)discoverPeers();})
 .on("presence",{event:"leave"},renderPresence);
 channel.subscribe(async status=>{if(status==="SUBSCRIBED"){await channel.track(presencePayload());say("remoteStatus","Private crew room connected");renderPresence();}else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")say("remoteStatus","Realtime authorization failed or timed out.");});
 stateChannel=db.channel("festival-production-state:"+eventId).on("postgres_changes",{event:"*",schema:"public",table:"podcast_documentary_festival_production_state",filter:"schedule_id=eq."+eventId},loadProductionState).on("postgres_changes",{event:"*",schema:"public",table:"podcast_documentary_festival_cues",filter:"schedule_id=eq."+eventId},loadProductionState).subscribe();await loadProductionState();await loadBannedUsers();
}
async function loadProductionState(){try{const r=await db.from("podcast_documentary_festival_production_state").select("show_status,current_cue_id,lower_third_text,updated_at").eq("schedule_id",eventId).maybeSingle();if(r.error)throw r.error;let cue=null;if(r.data?.current_cue_id){const c=await db.from("podcast_documentary_festival_cues").select("title,details").eq("id",r.data.current_cue_id).maybeSingle();cue=c.data;}const parts=["Show: "+(r.data?.show_status||"planned").toUpperCase()];if(cue?.title)parts.push("Active cue: "+cue.title);if(r.data?.lower_third_text)parts.push("Stage message: "+r.data.lower_third_text);say("remoteShowState",parts.join(" · "));}catch(e){say("remoteShowState","Shared show state is unavailable: "+(e.message||"access error"));}}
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
async function discoverPeers(){const ids=[...new Set(Object.values(channel.presenceState()).flat().map(x=>x.user_id).filter(x=>x&&x!==user.id))].sort();for(const id of ids){if(peers.size>=7)break;if(user.id.localeCompare(id)<0)await makeOffer(id);}}
function pcFor(id){
 if(peers.has(id))return peers.get(id);const pc=new RTCPeerConnection({iceServers,iceTransportPolicy:icePolicy});
 localStream?.getTracks().forEach(t=>pc.addTrack(t,localStream));
 pc.onicecandidate=e=>{if(e.candidate)sendSignal(id,"ice",e.candidate.toJSON());};
 pc.ontrack=e=>{let stream=streams.get(id);if(!stream){stream=new MediaStream();streams.set(id,stream);}if(!stream.getTracks().some(t=>t.id===e.track.id))stream.addTrack(e.track);if(selected===id)el("remoteProgram").srcObject=stream;renderPresence();};
 pc.onconnectionstatechange=()=>{const n=el("health-"+id);if(n)n.textContent="Connection: "+pc.connectionState+" · ICE "+pc.iceConnectionState;if(pc.iceConnectionState==="connected"||pc.iceConnectionState==="completed"){retryCounts.delete(id);clearTimeout(reconnectTimers.get(id));reconnectTimers.delete(id);}else if(["failed","disconnected"].includes(pc.iceConnectionState))schedulePeerRecovery(id,pc);};pc.oniceconnectionstatechange=()=>{const n=el("health-"+id);if(n)n.textContent="Connection: "+pc.connectionState+" · ICE "+pc.iceConnectionState;if(pc.iceConnectionState==="connected"||pc.iceConnectionState==="completed"){retryCounts.delete(id);clearTimeout(reconnectTimers.get(id));reconnectTimers.delete(id);}else if(["failed","disconnected"].includes(pc.iceConnectionState))schedulePeerRecovery(id,pc);};peers.set(id,pc);return pc;
}
async function makeOffer(id){if(peers.size>=7||peers.has(id))return;try{const pc=pcFor(id),offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal(id,"offer",pc.localDescription);}catch(e){console.warn(e);}}
function schedulePeerRecovery(id,pc){if(user.id.localeCompare(id)>0||reconnectTimers.has(id))return;const wait=pc.iceConnectionState==="disconnected"?5000:1000;reconnectTimers.set(id,setTimeout(()=>{reconnectTimers.delete(id);const attempts=retryCounts.get(id)||0;if(attempts>=3){say("remoteIceStatus","Automatic recovery limit reached for "+id.slice(0,8)+". Use Retry failed connections.");return;}retryCounts.set(id,attempts+1);restartPeer(id,pc);},wait));}
async function restartPeer(id,pc){if(!pc||pc.signalingState!=="stable")return;try{pc.setConfiguration({iceServers,iceTransportPolicy:icePolicy});pc.restartIce();const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendSignal(id,"offer",pc.localDescription);say("remoteIceStatus","Restarting ICE connection to "+id.slice(0,8)+"…");}catch(e){console.warn("ICE restart failed",e);}}\nasync function restartAllPeers(){for(const [id,pc] of peers){if(user.id.localeCompare(id)<0)await restartPeer(id,pc);else await sendSignal(id,"restart",{});}say("remoteIceStatus","Requested ICE recovery for eligible peer connections.");}
async function sendSignal(to,kind,data){await channel.send({type:"broadcast",event:"signal",payload:{from:user.id,to,kind,data}});}
async function flushIce(id,pc){const list=pendingIce.get(id)||[];pendingIce.delete(id);for(const c of list){try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch(e){console.warn("ICE candidate rejected",e);}}}
async function onSignal(p){if(!p||p.to!==user.id||p.from===user.id)return;try{let pc=peers.get(p.from);if(p.kind==="restart"&&pc&&user.id.localeCompare(p.from)<0){await restartPeer(p.from,pc);return;}if(p.kind==="offer"){if(!joined||peers.size>=6)return;pc=pcFor(p.from);await pc.setRemoteDescription(new RTCSessionDescription(p.data));await flushIce(p.from,pc);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await sendSignal(p.from,"answer",pc.localDescription);}else if(p.kind==="answer"&&pc){await pc.setRemoteDescription(new RTCSessionDescription(p.data));await flushIce(p.from,pc);}else if(p.kind==="ice"&&pc&&p.data){if(pc.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(p.data));else{const list=pendingIce.get(p.from)||[];list.push(p.data);pendingIce.set(p.from,list);}}}catch(e){console.warn("Remote signaling error",e);}}
function renderPresence(){
 const all=Object.values(channel.presenceState()).flat().filter(x=>x.role!=="obs_bridge"),users=new Map();all.forEach(x=>{if(x.user_id)users.set(x.user_id,x);});say("remoteCount",users.size+" online");
 const list=el("remoteParticipants");list.innerHTML="";if(!users.size){list.textContent="No contributors connected.";return}
 users.forEach(p=>{const card=document.createElement("article");card.className="remote-person";const h=document.createElement("strong");h.textContent=p.display_name||p.role||"Crew member";const meta=document.createElement("p");meta.className="remote-muted";meta.textContent=(p.role||"crew")+" · "+(p.camera?"Camera on":"Camera off")+" · "+(p.audio?"Mic on":"Mic off");card.append(h,meta);const v=document.createElement("video");v.autoplay=true;v.playsInline=true;v.muted=true;v.className="remote-thumb";if(streams.has(p.user_id))v.srcObject=streams.get(p.user_id);card.append(v);const health=document.createElement("p");health.id="health-"+p.user_id;health.className="remote-health";health.textContent=peers.has(p.user_id)?"Connection: "+peers.get(p.user_id).connectionState:"Waiting for media";card.append(health);
 if(canDirect()&&p.user_id!==user.id&&p.role!=="obs_bridge"&&!["director","producer","stage_manager"].includes(p.role)){const b=document.createElement("button");b.className="remote-btn";b.textContent=selected===p.user_id?"On studio preview":"Take to studio preview";b.onclick=()=>take(p.user_id);card.append(b);const ban=document.createElement("button");ban.className="remote-btn";ban.textContent="Remove & ban";ban.onclick=()=>moderateUser(p.user_id,p.display_name||"Contributor");card.append(ban);}list.append(card);});
}
function take(id){if(!canDirect())return;selected=id||null;const stream=id?streams.get(id):null;el("remoteProgram").srcObject=stream||null;say("remoteProgramLabel",stream?"Selected contributor: "+(staff.find(x=>x.user_id===id)?.display_name||"Remote crew"):"No guest feed selected.");channel.send({type:"broadcast",event:"take",payload:{from:user.id,user_id:selected}});renderPresence();}
function applyTake(p){selected=p?.user_id||null;const stream=selected?streams.get(selected):null;el("remoteProgram").srcObject=stream||null;say("remoteProgramLabel",stream?"Director selected a remote contributor for studio preview.":"Director cleared the selected feed.");}
function announce(message){if(!canDirect())return;channel.send({type:"broadcast",event:"coordination",payload:{from:user.id,message}});say("remoteDirectorNote",message);}
function toggle(kind,button){const t=localStream?.getTracks().find(x=>x.kind===kind);if(!t)return;t.enabled=!t.enabled;button.textContent=kind==="audio"?(t.enabled?"Mute microphone":"Unmute microphone"):(t.enabled?"Turn camera off":"Turn camera on");channel.track(presencePayload());}
async function updateStats(){for(const [id,pc] of peers){try{const stats=await pc.getStats();let video=null,audio=null;stats.forEach(x=>{if(x.type==="inbound-rtp"&&!x.isRemote){if(x.kind==="video"||x.mediaType==="video")video=x;if(x.kind==="audio"||x.mediaType==="audio")audio=x;}});const n=el("health-"+id);if(n){const parts=[];if(audio){const lost=audio.packetsLost||0,got=audio.packetsReceived||0;parts.push("Audio "+got+" packets · "+(got+lost?Math.round(lost/(got+lost)*100):0)+"% loss");}if(video){const lost=video.packetsLost||0,got=video.packetsReceived||0;parts.push("Video "+(video.frameWidth||"—")+"×"+(video.frameHeight||"—")+" · "+(got+lost?Math.round(lost/(got+lost)*100):0)+"% loss");}n.textContent=parts.join(" | ")||"Waiting for media statistics";}}catch{}}}

async function applyIceSettings(){
 const urls=el("remoteTurnUrls").value.split(",").map(x=>x.trim()).filter(Boolean),u=el("remoteTurnUser").value.trim(),c=el("remoteTurnCredential").value;
 if(urls.length&&(!u||!c)){say("remoteIceStatus","TURN URLs require both a username and credential.");return;}
 icePolicy=el("remoteIcePolicy").value;iceServers=[{urls:"stun:stun.l.google.com:19302"}];
 if(urls.length)iceServers.push({urls,username:u,credential:c});
 for(const [id,pc] of peers){try{pc.setConfiguration({iceServers,iceTransportPolicy:icePolicy});}catch(e){say("remoteIceStatus",e.message);return;}}
 say("remoteIceStatus",urls.length?"TURN configuration applied in this tab. Restarting peer connections…":"STUN-only configuration applied. Add TURN for networks that block direct paths.");
 await restartAllPeers();
}
async function moderateUser(id,name){
 if(!canDirect()||id===user.id||staff.some(x=>x.user_id===id&&["director","producer","stage_manager"].includes(x.role)))return;
 const reason=prompt("Reason for removing "+name+"? (Optional)","");if(reason===null)return;
 const r=await db.from("podcast_documentary_festival_remote_bans").insert({festival_id:festivalId,schedule_id:eventId,user_id:id,reason,created_by:user.id});
 if(r.error){say("remoteDirectorNote","Could not apply moderation: "+r.error.message);return;}
 await channel.send({type:"broadcast",event:"moderation",payload:{from:user.id,to:id,action:"remove",reason}});
 say("remoteDirectorNote",name+" was removed and blocked from rejoining this event.");
 await loadBannedUsers();
}
async function handleModeration(p){
 if(!p||p.to!==user.id)return;
 if(p.action==="remove"){joined=false;clearInterval(statsTimer);for(const [id,pc] of peers){clearTimeout(reconnectTimers.get(id));pc.close();}peers.clear();localStream?.getTracks().forEach(t=>t.stop());localStream=null;await channel?.untrack();el("remoteJoin").disabled=true;el("remoteLeave").disabled=true;say("remoteStatus","Removed by production director");say("remoteLocalHealth",p.reason||"Your contribution was ended by festival production.");}
}
async function loadBannedUsers(){
 if(!canDirect())return;const r=await db.from("podcast_documentary_festival_remote_bans").select("id,user_id,reason,created_at").eq("schedule_id",eventId).order("created_at",{ascending:false});
 const box=el("remoteBannedList");if(!box)return;box.innerHTML="<strong>Blocked from this event</strong>";
 if(r.error){box.textContent="Moderation list unavailable: "+r.error.message;return;}
 if(!r.data?.length){box.textContent="No contributors are currently blocked.";return;}
 for(const item of r.data){const row=document.createElement("p");row.textContent=item.user_id.slice(0,8)+" · "+(item.reason||"No reason recorded")+" ";const b=document.createElement("button");b.className="remote-btn";b.textContent="Unblock";b.onclick=async()=>{const d=await db.from("podcast_documentary_festival_remote_bans").delete().eq("id",item.id);if(d.error)say("remoteDirectorNote",d.error.message);else{say("remoteDirectorNote","Contributor unblocked. They may rejoin.");loadBannedUsers();}};row.append(b);box.append(row);}
}
async function sha256(value){const data=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(data)).map(x=>x.toString(16).padStart(2,"0")).join("");}
function obsSend(type,data={}){
 if(!obsSocket||obsSocket.readyState!==WebSocket.OPEN)throw new Error("OBS is not connected");
 const id=String(++obsSeq);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{obsPending.delete(id);reject(new Error("OBS request timed out"));},9000);obsPending.set(id,{resolve,reject,timer});obsSocket.send(JSON.stringify({op:6,d:{requestType:type,requestId:id,requestData:data}}));});
}
async function connectRemoteObs(){
 try{if(obsSocket)obsSocket.close();const address=el("remoteObsAddress").value.trim();if(!/^wss?:\/\//i.test(address))throw new Error("Enter a valid ws:// or wss:// OBS address.");
 obsSocket=new WebSocket(address);say("remoteObsStatus","Connecting to OBS…");
 obsSocket.onmessage=async ev=>{let m;try{m=JSON.parse(ev.data);}catch{return;}
 if(m.op===0){const identify={rpcVersion:1};if(m.d.authentication){const pass=el("remoteObsPassword").value;if(!pass){say("remoteObsStatus","OBS password required.");return;}identify.authentication=await sha256(await sha256(pass+m.d.authentication.salt)+m.d.authentication.challenge);}obsSocket.send(JSON.stringify({op:1,d:identify}));}
 else if(m.op===2){say("remoteObsStatus","OBS connected. Loading scenes…");try{const x=await obsSend("GetSceneList");obsScenes=x.scenes||[];el("remoteObsScene").innerHTML=obsScenes.map(s=>'<option value="'+esc(s.sceneName)+'">'+esc(s.sceneName)+'</option>').join("");el("remoteObsCreate").disabled=false;say("remoteObsStatus","OBS connected. Select a scene and create the browser source.");}catch(e){say("remoteObsStatus",e.message);}}
 else if(m.op===7){const p=obsPending.get(m.d.requestId);if(p){clearTimeout(p.timer);obsPending.delete(m.d.requestId);if(m.d.requestStatus?.result)p.resolve(m.d.responseData||{});else p.reject(new Error(m.d.requestStatus?.comment||"OBS request failed"));}}
 };
 obsSocket.onerror=()=>say("remoteObsStatus","OBS WebSocket connection failed. Check OBS settings, address, firewall and password.");
 obsSocket.onclose=()=>{say("remoteObsStatus","OBS disconnected.");for(const p of obsPending.values()){clearTimeout(p.timer);p.reject(new Error("OBS disconnected"));}obsPending.clear();};
 }catch(e){say("remoteObsStatus",e.message);}
}
async function createObsProgramSource(){
 try{
 if(!obsSocket||obsSocket.readyState!==WebSocket.OPEN)throw new Error("Connect to OBS first.");
 const session=(await db.auth.getSession()).data?.session;if(!session?.access_token)throw new Error("Your CrowRules session has expired. Sign in again.");
 const scene=el("remoteObsScene").value;if(!scene)throw new Error("Choose an OBS scene.");
 const url=location.origin+location.pathname.replace("documentary-festival-remote.html","documentary-festival-obs-output.html")+"?id="+encodeURIComponent(festivalId)+"&event="+encodeURIComponent(eventId)+"&room="+encodeURIComponent(roomKey)+"#token="+encodeURIComponent(session.access_token);
 const decoded=JSON.parse(atob(session.access_token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));const expires=decoded.exp?new Date(decoded.exp*1000).toLocaleTimeString():"unknown";
 const inputName="CrowRules Remote Program";const settings={url,width:1920,height:1080,fps:30,css:"html,body{margin:0;padding:0;background:transparent;overflow:hidden;}video{width:100vw;height:100vh;object-fit:contain;background:#000;}"};
 const inputs=await obsSend("GetInputList");const exists=(inputs.inputs||[]).some(x=>x.inputName===inputName);
 if(exists)await obsSend("SetInputSettings",{inputName,inputSettings:settings,overlay:true});
 else await obsSend("CreateInput",{sceneName:scene,inputName,inputKind:"browser_source",inputSettings:settings,sceneItemEnabled:true});
 say("remoteObsStatus","OBS browser source is ready in scene "+scene+".");
 say("remoteObsLinkStatus","Bridge link generated. The access token expires around "+expires+". Refresh the source after token expiry.");
 }catch(e){say("remoteObsStatus",e.message||"Could not create OBS browser source.");}
}

async function leave(){clearInterval(statsTimer);statsTimer=null;for(const pc of peers.values())pc.close();peers.clear();streams.clear();localStream?.getTracks().forEach(t=>t.stop());localStream=null;joined=false;await channel?.untrack();if(canDirect())await db.from("podcast_documentary_festival_remote_sessions").update({status:"waiting",updated_at:new Date().toISOString()}).eq("schedule_id",eventId);el("remoteLocal").srcObject=null;el("remoteProgram").srcObject=null;el("remoteJoin").disabled=false;el("remoteLeave").disabled=true;el("remoteMic").disabled=true;el("remoteCam").disabled=true;say("remoteStatus","You left the room");say("remoteLocalHealth","Camera and microphone are off.");renderPresence();}
window.addEventListener("beforeunload",()=>{if(channel)db.removeChannel(channel);if(stateChannel)db.removeChannel(stateChannel);for(const [id,pc] of peers){clearTimeout(reconnectTimers.get(id));pc.close();}localStream?.getTracks().forEach(t=>t.stop());});
if(room)init();else operationsShortcut();
})();