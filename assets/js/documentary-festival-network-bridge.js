(() => {
"use strict";
const params=new URLSearchParams(location.search),routeId=params.get("route"),side=params.get("side"),studioId=params.get("studio"),eventId=params.get("event"),festivalId=params.get("festival"),token=new URLSearchParams(location.hash.slice(1)).get("token");
const video=document.getElementById("bridgeVideo"),status=document.getElementById("bridgeStatus"),overlay=document.getElementById("bridgeOverlay"),controls=document.getElementById("sourceControls"),turnControls=document.getElementById("turnControls");
const endpointId=crypto.randomUUID(),userId=(()=>{try{return JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).sub}catch{return null}})();
let db,routeChannel,remoteChannel,routePeer=null,routePeerId=null,routeRetryTimer=null,remotePeers=new Map(),remoteStreams=new Map(),pendingRemoteIce=new Map(),pendingRouteIce=[],selectedUser=null,selectedStream=null,localSourceStream=null,statsTimer=null,heartbeatTimer=null,routeStatusTimer=null,retryTimer=null,retries=0,iceServers=[{urls:"stun:stun.l.google.com:19302"}],icePolicy="all",routeSenders=[],lastBytes=0,lastStatsAt=0,closed=false;
const say=(s)=>{status.textContent=s;},overlayText=s=>{overlay.textContent=s;};
function send(channel,to,kind,data){return channel.send({type:"broadcast",event:"signal",payload:{from:endpointId,to,kind,data}});}
function pcForRemote(id){
 if(remotePeers.has(id))return remotePeers.get(id);
 const pc=new RTCPeerConnection({iceServers,iceTransportPolicy:icePolicy});
 pc.addTransceiver("video",{direction:"recvonly"});pc.addTransceiver("audio",{direction:"recvonly"});
 pc.onicecandidate=e=>{if(e.candidate)send(remoteChannel,id,"ice",e.candidate.toJSON());};
 pc.ontrack=e=>{let stream=remoteStreams.get(id);if(!stream){stream=new MediaStream();remoteStreams.set(id,stream);}if(!stream.getTracks().some(t=>t.id===e.track.id))stream.addTrack(e.track);if(selectedUser===id)selectFeed(id);};
 pc.oniceconnectionstatechange=()=>{if(["failed","disconnected"].includes(pc.iceConnectionState))scheduleRemoteRestart(id,pc);};
 remotePeers.set(id,pc);return pc;
}
async function offerRemote(id){if(remotePeers.has(id)||!remoteChannel)return;try{const pc=pcForRemote(id),o=await pc.createOffer();await pc.setLocalDescription(o);await send(remoteChannel,id,"offer",pc.localDescription);}catch(e){console.warn("Source room offer",e);}}
async function flushRemote(id,pc){for(const c of pendingRemoteIce.get(id)||[]){try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch(e){console.warn(e);}}pendingRemoteIce.delete(id);}
async function remoteSignal(p){
 if(!p||p.to!==endpointId||p.from===endpointId)return;
 try{let pc=remotePeers.get(p.from);
 if(p.kind==="offer"){pc=pcForRemote(p.from);await pc.setRemoteDescription(new RTCSessionDescription(p.data));await flushRemote(p.from,pc);const a=await pc.createAnswer();await pc.setLocalDescription(a);await send(remoteChannel,p.from,"answer",pc.localDescription);}
 else if(p.kind==="answer"&&pc){await pc.setRemoteDescription(new RTCSessionDescription(p.data));await flushRemote(p.from,pc);}
 else if(p.kind==="ice"&&pc&&p.data){if(pc.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(p.data));else{const list=pendingRemoteIce.get(p.from)||[];list.push(p.data);pendingRemoteIce.set(p.from,list);}}
 else if(p.kind==="restart"&&pc&&endpointId.localeCompare(p.from)<0)await restartRemote(p.from,pc);
 }catch(e){console.warn("Source room signaling",e);}
}
function discoverRemote(){
 if(!remoteChannel)return;
 const ids=[...new Set(Object.values(remoteChannel.presenceState()).flat().filter(x=>x.role!=="obs_bridge").map(x=>x.user_id).filter(x=>x&&x!==endpointId))].sort();
 for(const id of ids)if(endpointId.localeCompare(id)<0)offerRemote(id);
}
function scheduleRemoteRestart(id,pc){
 if(endpointId.localeCompare(id)>0||retryTimer)return;
 retryTimer=setTimeout(async()=>{retryTimer=null;if(retries++<4)await restartRemote(id,pc);},pc.iceConnectionState==="disconnected"?4000:1000);
}
async function restartRemote(id,pc){
 if(!pc||pc.signalingState!=="stable")return;
 try{pc.setConfiguration({iceServers,iceTransportPolicy:icePolicy});pc.restartIce();const o=await pc.createOffer();await pc.setLocalDescription(o);await send(remoteChannel,id,"offer",pc.localDescription);}catch(e){console.warn("Remote ICE restart",e);}
}
function selectFeed(id){
 selectedUser=id||null;selectedStream=id?remoteStreams.get(id)||null:null;
 if(side==="source"){
  const activeStream=localSourceStream||selectedStream;
  const videoTrack=activeStream?.getVideoTracks()[0]||null,audioTrack=activeStream?.getAudioTracks()[0]||null;
  const videoSender=routeSenders.find(x=>x.trackKind==="video"),audioSender=routeSenders.find(x=>x.trackKind==="audio");
  videoSender?.sender.replaceTrack(videoTrack).catch(console.warn);audioSender?.sender.replaceTrack(audioTrack).catch(console.warn);
  video.muted=true;video.srcObject=activeStream||null;if(activeStream)video.play().catch(()=>{});
  routeChannel?.send({type:"broadcast",event:"program",payload:{active:!!videoTrack}}).catch(console.warn);
  overlayText(localSourceStream?"OBS Virtual Camera / local studio source relaying to destination":selectedStream?"Director-selected remote contributor relaying to destination":"Waiting for a studio source or director-selected contributor…");
 }
}
async function routeOffer(targetId){
 if(routePeer&&routePeerId===targetId)return;
 if(routePeer)routePeer.close();pendingRouteIce=[];
 routePeerId=targetId;
 routePeer=new RTCPeerConnection({iceServers,iceTransportPolicy:icePolicy});
 const pc=routePeer;
 pc.onicecandidate=e=>{if(e.candidate)send(routeChannel,targetId,"ice",e.candidate.toJSON());};
 pc.oniceconnectionstatechange=()=>{if(["failed","disconnected"].includes(pc.iceConnectionState))restartRoute();};
 pc.onconnectionstatechange=()=>say("Network route · "+pc.connectionState);
 pc.addTransceiver("video",{direction:"sendonly"});pc.addTransceiver("audio",{direction:"sendonly"});
 routeSenders=pc.getTransceivers().map(t=>({sender:t.sender,trackKind:t.receiver.track.kind}));
 await selectFeed(selectedUser);
 const o=await pc.createOffer();await pc.setLocalDescription(o);await send(routeChannel,targetId,"offer",pc.localDescription);
}
async function routeSignal(p){
 if(!p||p.to!==endpointId||p.from===endpointId)return;
 try{
 if(p.kind==="offer"&&side==="target"){
  if(!routePeer||routePeerId!==p.from){routePeer?.close();pendingRouteIce=[];video.srcObject=null;routePeer=new RTCPeerConnection({iceServers,iceTransportPolicy:icePolicy});routePeer.onicecandidate=e=>{if(e.candidate)send(routeChannel,p.from,"ice",e.candidate.toJSON());};routePeer.ontrack=e=>{let s=video.srcObject;if(!s){s=new MediaStream();video.srcObject=s;}if(!s.getTracks().some(t=>t.id===e.track.id))s.addTrack(e.track);video.muted=false;video.style.opacity="1";video.play().catch(()=>{});overlayText("Live inter-studio contribution · "+studioId);};routePeerId=p.from;routePeer.oniceconnectionstatechange=()=>{if(["failed","disconnected"].includes(routePeer.iceConnectionState))send(routeChannel,p.from,"restart",{});};routePeer.onconnectionstatechange=()=>say("Network route · "+routePeer.connectionState);}
  await routePeer.setRemoteDescription(new RTCSessionDescription(p.data));for(const c of pendingRouteIce){try{await routePeer.addIceCandidate(new RTCIceCandidate(c));}catch(e){console.warn(e);}}pendingRouteIce=[];const a=await routePeer.createAnswer();await routePeer.setLocalDescription(a);await send(routeChannel,p.from,"answer",routePeer.localDescription);
 }else if(p.kind==="answer"&&side==="source"&&routePeer&&p.from===routePeerId){await routePeer.setRemoteDescription(new RTCSessionDescription(p.data));}
 else if(p.kind==="ice"&&p.data){if(routePeerId&&p.from!==routePeerId)return;if(routePeer?.remoteDescription)await routePeer.addIceCandidate(new RTCIceCandidate(p.data));else pendingRouteIce.push(p.data);}
 else if(p.kind==="restart"&&routePeer&&side==="source")await restartRoute();
 }catch(e){console.warn("Network route signaling",e);overlayText("Route signaling error · "+e.message);}
}
async function restartRoute(){
 if(!routePeer||routePeer.signalingState!=="stable"||side!=="source"||routeRetryTimer)return;
 routeRetryTimer=setTimeout(async()=>{
  routeRetryTimer=null;if(!routePeer||closed)return;if(routePeer.signalingState!=="stable"){routeRetryTimer=setTimeout(()=>{routeRetryTimer=null;restartRoute();},1000);return;}
  try{routePeer.setConfiguration({iceServers,iceTransportPolicy:icePolicy});routePeer.restartIce();const o=await routePeer.createOffer();await routePeer.setLocalDescription(o);const target=Object.values(routeChannel.presenceState()).flat().find(x=>x.side==="target"&&x.endpoint_id===routePeerId);if(target)await send(routeChannel,target.endpoint_id,"offer",routePeer.localDescription);}catch(e){console.warn("Route ICE restart",e);}
 },1200);
}
function syncRoutePresence(){if(side==="source"){discoverRoute();return;}if(side==="target"&&routeChannel){const source=Object.values(routeChannel.presenceState()).flat().some(x=>x.side==="source");if(!source){video.srcObject=null;overlayText("Source relay is offline · waiting for source studio");}}}
async function discoverRoute(){
 if(!routeChannel||side!=="source"||closed)return;
 const target=Object.values(routeChannel.presenceState()).flat().find(x=>x.side==="target"&&x.endpoint_id);
 if(target)await routeOffer(target.endpoint_id);
}
function applyTake(p){if(side!=="source"||!p)return;selectFeed(p.user_id||null);}
async function loadCaptureDevices(){
 try{
  let permission;try{permission=await navigator.mediaDevices.getUserMedia({video:true,audio:true});}catch{permission=await navigator.mediaDevices.getUserMedia({video:true});}
  permission.getTracks().forEach(t=>t.stop());
  const devices=await navigator.mediaDevices.enumerateDevices(),videos=devices.filter(d=>d.kind==="videoinput"),audios=devices.filter(d=>d.kind==="audioinput");
  const v=document.getElementById("videoDevice"),a=document.getElementById("audioDevice");
  v.innerHTML='<option value="default">Default camera</option>'+videos.map((d,i)=>'<option value="'+d.deviceId+'">'+(d.label||("Camera "+(i+1)))+'</option>').join("");
  a.innerHTML='<option value="">No audio input</option><option value="default">Default audio input</option>'+audios.map((d,i)=>'<option value="'+d.deviceId+'">'+(d.label||("Audio input "+(i+1)))+'</option>').join("");
  document.getElementById("turnStatus").textContent="Devices loaded. Start OBS Virtual Camera before selecting it as the video source.";
 }catch(e){document.getElementById("turnStatus").textContent="Could not enumerate media devices: "+e.message;}
}
async function startDeviceSource(){
 try{
  if(side!=="source")throw new Error("Only the source relay can capture a studio device.");
  const videoId=document.getElementById("videoDevice").value,audioId=document.getElementById("audioDevice").value;
  const videoConstraint=videoId&&videoId!=="default"?{deviceId:{exact:videoId},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:30}}:true;
  const audioConstraint=!audioId?false:audioId==="default"?{echoCancellation:false,noiseSuppression:false,autoGainControl:false}:{deviceId:{exact:audioId},echoCancellation:false,noiseSuppression:false,autoGainControl:false};
  const stream=await navigator.mediaDevices.getUserMedia({video:videoConstraint,audio:audioConstraint});
  if(!stream.getVideoTracks().length)throw new Error("The selected source did not provide video.");
  localSourceStream?.getTracks().forEach(t=>t.stop());localSourceStream=stream;
  stream.getTracks().forEach(t=>{t.onended=()=>{if(localSourceStream===stream){localSourceStream=null;selectFeed(selectedUser);}};});
  selectFeed(selectedUser);say("Source studio capture active · "+stream.getVideoTracks()[0].label);
 }catch(e){say("Studio capture failed · "+e.message);overlayText(e.message);}
}
function stopDeviceSource(){
 localSourceStream?.getTracks().forEach(t=>t.stop());localSourceStream=null;selectFeed(selectedUser);say("Using the source event's director-selected contribution.");
}
function updateTurn(){
 const urls=document.getElementById("turnUrls").value.split(",").map(x=>x.trim()).filter(Boolean),username=document.getElementById("turnUser").value.trim(),credential=document.getElementById("turnCredential").value;
 if(urls.length&&(!username||!credential)){document.getElementById("turnStatus").textContent="TURN URLs require both username and credential.";return;}
 iceServers=[{urls:"stun:stun.l.google.com:19302"}];if(urls.length)iceServers.push({urls,username,credential});
 for(const pc of remotePeers.values())pc.setConfiguration({iceServers,iceTransportPolicy:icePolicy});if(routePeer)routePeer.setConfiguration({iceServers,iceTransportPolicy:icePolicy});
 document.getElementById("turnStatus").textContent=urls.length?"TURN settings applied in this browser session.":"STUN-only mode. Add TURN for restrictive NATs.";
 for(const [id,pc] of remotePeers)restartRemote(id,pc);if(routePeer&&side==="source")restartRoute();else if(routePeer&&side==="target"){const source=Object.values(routeChannel.presenceState()).flat().find(x=>x.side==="source");if(source)send(routeChannel,source.endpoint_id,"restart",{});}
}
async function reportTelemetry(forceState){
 let connectionState=forceState||routePeer?.connectionState||"connecting",iceState=routePeer?.iceConnectionState||"new",rtt=null,bitrate=null,lost=0,frames=0;
 if(connectionState==="new")connectionState="connecting";
 try{if(routePeer){const stats=await routePeer.getStats();let bytes=0;stats.forEach(x=>{if(x.type==="candidate-pair"&&x.state==="succeeded"&&x.currentRoundTripTime!=null)rtt=x.currentRoundTripTime*1000;if(side==="source"&&x.type==="outbound-rtp"&&x.kind==="video")bytes+=x.bytesSent||0;if(side==="target"&&x.type==="inbound-rtp"&&x.kind==="video"){bytes+=x.bytesReceived||0;lost+=x.packetsLost||0;frames+=x.framesDecoded||0;}});const now=Date.now();if(lastStatsAt&&now>lastStatsAt)bitrate=Math.max(0,((bytes-lastBytes)*8/(now-lastStatsAt)));lastBytes=bytes;lastStatsAt=now;}
 }catch(e){console.warn("Network stats",e);}
 const payload={festival_id:festivalId,route_id:routeId,studio_id:studioId,schedule_id:eventId,side,endpoint_id:endpointId,user_id:userId,connection_state:connectionState,ice_state:iceState,rtt_ms:rtt==null?null:Number(rtt.toFixed(2)),bitrate_kbps:bitrate==null?null:Number(bitrate.toFixed(2)),packets_lost:lost,frames_received:frames,last_seen_at:new Date().toISOString(),updated_at:new Date().toISOString()};
 try{const r=await db.from("podcast_documentary_festival_network_connections").upsert(payload,{onConflict:"endpoint_id"});if(r.error)console.warn("Telemetry write",r.error.message);}catch(e){console.warn(e);}
}
async function start(){
 if(!window.supabase||!window.CR_CONFIG||!routeId||!studioId||!eventId||!festivalId||!["source","target"].includes(side)||!token||!userId){say("Bridge authorization missing");overlayText("Open this bridge from the signed-in Network Master Control dashboard.");return;}
 try{
 const claims=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));if(claims.exp*1000<Date.now())throw new Error("Access token expired. Refresh the bridge link from Network Master Control.");
 db=window.supabase.createClient(window.CR_CONFIG.supabaseUrl,window.CR_CONFIG.supabasePublishableKey,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
 await db.realtime.setAuth(token);
 routeChannel=db.channel("festival-network-route:"+routeId,{config:{private:true,presence:{key:endpointId}}})
  .on("broadcast",{event:"signal"},({payload})=>routeSignal(payload))
  .on("broadcast",{event:"program"},({payload})=>{if(side==="target"){if(payload?.active===false){video.style.opacity="0";overlayText("Source director cleared the selected contribution.");}else if(payload?.active===true){video.style.opacity="1";video.play().catch(()=>{});overlayText("Live inter-studio contribution · "+studioId);}}})
  .on("presence",{event:"sync"},syncRoutePresence).on("presence",{event:"join"},syncRoutePresence);
 routeChannel.subscribe(async state=>{
  if(state==="SUBSCRIBED"){
   await routeChannel.track({endpoint_id:endpointId,user_id:userId,side,studio_id:studioId,schedule_id:eventId,role:"network_bridge",joined_at:new Date().toISOString()});
   say("Private route connected · "+side.toUpperCase()+" endpoint");
   if(side==="source")await connectSourceRoom();
   else overlayText("Destination ready · waiting for the source studio feed");
   heartbeatTimer=setInterval(reportTelemetry,5000);routeStatusTimer=setInterval(checkRouteStatus,10000);reportTelemetry();
  }else if(state==="CHANNEL_ERROR"||state==="TIMED_OUT"){say("Route authorization failed");overlayText("The route must be approved or active, and your account must be assigned to this studio.");}
 });
 }catch(e){say("Bridge failed · "+(e.message||"connection error"));overlayText(e.message||"Unable to start bridge.");}
}
async function connectSourceRoom(){
 remoteChannel=db.channel("festival-remote:"+eventId+":production",{config:{private:true,presence:{key:endpointId}}})
 .on("broadcast",{event:"signal"},({payload})=>remoteSignal(payload))
 .on("broadcast",{event:"take"},({payload})=>applyTake(payload))
 .on("presence",{event:"sync"},discoverRemote).on("presence",{event:"join"},discoverRemote);
 remoteChannel.subscribe(async state=>{
  if(state==="SUBSCRIBED"){await remoteChannel.track({user_id:endpointId,role:"obs_bridge",display_name:"Network Media Relay",camera:false,audio:false});say("Source room connected · waiting for selected contributor");overlayText("Source relay connected · waiting for the director to take a contributor");await discoverRemote();}
  else if(state==="CHANNEL_ERROR"||state==="TIMED_OUT"){say("Source event room authorization failed");overlayText("You need production-room access for the source event as well as network route access.");}
 });
}
async function checkRouteStatus(){try{const r=await db.from("podcast_documentary_festival_camera_routes").select("status").eq("id",routeId).maybeSingle();if(!r.error&&r.data&&!["approved","active"].includes(r.data.status)){say("Route "+r.data.status);overlayText("This inter-studio route was paused or closed by network master control.");await reportTelemetry("closed");cleanup();}}catch(e){console.warn("Route status check",e);}}
function cleanup(){
 closed=true;clearInterval(heartbeatTimer);clearInterval(statsTimer);clearInterval(routeStatusTimer);video.srcObject=null;if(retryTimer)clearTimeout(retryTimer);if(routeRetryTimer)clearTimeout(routeRetryTimer);
 if(routeChannel)db.removeChannel(routeChannel);if(remoteChannel)db.removeChannel(remoteChannel);
 for(const pc of remotePeers.values())pc.close();remotePeers.clear();routePeer?.close();localSourceStream?.getTracks().forEach(t=>t.stop());localSourceStream=null;
}
window.addEventListener("beforeunload",()=>{reportTelemetry("closed").finally(cleanup);});
controls.hidden=side!=="source";turnControls.hidden=side!=="source";document.getElementById("applyTurn").onclick=updateTurn;document.getElementById("loadDevices").onclick=loadCaptureDevices;document.getElementById("startDevice").onclick=startDeviceSource;document.getElementById("stopDevice").onclick=stopDeviceSource;window.addEventListener("keydown",e=>{if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==="t"){turnControls.hidden=!turnControls.hidden;if(side==="source")controls.hidden=!controls.hidden;}});
start();
})();