(() => {
"use strict";
const db=window.crSupabase,params=new URLSearchParams(location.search),festivalId=params.get("id"),root=document.querySelector("#networkApp");
const $=id=>document.getElementById(id),esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user,festival,staff=[],routes=[],studios=[],obsSocket=null,obsPending=new Map(),obsSeq=0,obsScenes=[],activeRoute=null,transferBusy=new Set(),pollTimer=null,obsConnected=false;
const leadRoles=["director","technical_director","producer","stage_manager"];
function message(s,bad=false){const n=$("network58Notice");if(n){n.textContent=s;n.classList.toggle("bad",bad);}}
function routeLabel(r){const a=studios.find(x=>x.id===r.source_studio_id),b=studios.find(x=>x.id===r.target_studio_id);return (a?.name||"Source")+" → "+(b?.name||"Destination")+" · "+r.status;}
function panel(){
 const box=document.createElement("section");box.className="panel";box.id="phase558MasterControl";
 box.innerHTML=`
 <div class="panel-head"><div><span class="eyebrow">PHASE 5.58 · LIVE INTER-STUDIO MEDIA ROUTING</span><h2>Network Master Control</h2><p class="muted">Forward the source OBS Virtual Camera program or the source event director’s selected live contributor feed to a destination OBS Browser Source. Routes must be approved or active. For destination TURN settings, use OBS Browser Source → Interact and press Ctrl+Shift+T. <a href="docs/PHASE-5-58-DISTRIBUTED-NETWORK-MASTER-CONTROL.md" target="_blank" rel="noopener">Open setup guide</a>.</p></div><span class="status ready">Private WebRTC</span></div>
 <div class="form-grid">
  <label class="wide">Approved camera route<select id="network58Route"><option value="">Loading approved routes…</option></select></label>
  <button class="btn primary" id="network58OpenSource">Open source relay page</button>
  <button class="btn" id="network58CopySource">Copy source relay link</button>
  <label>Destination OBS WebSocket<input id="network58ObsAddress" value="ws://127.0.0.1:4455"></label>
  <label>Destination OBS password<input id="network58ObsPassword" type="password" autocomplete="off"></label>
  <button class="btn" id="network58ConnectObs">Connect destination OBS</button>
  <label>Destination OBS scene<select id="network58Scene"><option value="">Connect to OBS first</option></select></label>
  <button class="btn primary" id="network58CreateSource" disabled>Create / refresh network feed source</button>
  <button class="btn" id="network58TakeProgram" disabled>Take destination program</button>
  <p class="muted wide" id="network58ObsStatus">OBS is not connected. The password is held only in this tab.</p>
  <p class="muted wide" id="network58Links">Select an approved route to generate private endpoint links.</p>
 </div>
 <div class="panel-head" style="margin-top:22px"><div><span class="eyebrow">NETWORK HEALTH</span><h2>Live connection telemetry</h2><p class="muted">Bridge endpoints report ICE state, round-trip time, throughput, packet loss, and last-seen time.</p></div><button class="btn" id="network58Refresh">Refresh telemetry</button></div>
 <div id="network58Notice" class="notice">Loading live network status…</div><div id="network58Telemetry" class="record-list"></div>
 <div class="panel-head" style="margin-top:22px"><div><span class="eyebrow">AUTOMATED RECORDING HANDOFF</span><h2>Archive transfer verification</h2><p class="muted">New recording metadata is queued by the Network workspace. While this dashboard is open, eligible private studio recordings are copied into the festival archive folder and verified by object size and ETag when available (otherwise size and MIME type).</p></div><button class="btn" id="network58ArchiveNow">Run archive handoff</button></div>
 <div id="network58Archive" class="record-list"></div>`;
 root.append(box);
 $("network58Route").onchange=()=>{activeRoute=routes.find(x=>x.id===$("network58Route").value)||null;renderRouteLinks();};
 $("network58OpenSource").onclick=openSourceRelay;$("network58CopySource").onclick=copySourceRelay;
 $("network58ConnectObs").onclick=connectObs;$("network58CreateSource").onclick=createTargetSource;$("network58TakeProgram").onclick=takeProgram;
 $("network58Refresh").onclick=refreshTelemetry;$("network58ArchiveNow").onclick=()=>processArchiveQueue(true);
}
function endpointUrl(route,side){
 const studio=side==="source"?route.source_studio_id:route.target_studio_id,event=side==="source"?route.source_schedule_id:route.target_schedule_id;
 return location.origin+location.pathname.replace("documentary-festival-network.html","documentary-festival-network-bridge.html")+"?route="+encodeURIComponent(route.id)+"&festival="+encodeURIComponent(festivalId)+"&studio="+encodeURIComponent(studio)+"&event="+encodeURIComponent(event)+"&side="+side+"#token="+encodeURIComponent(window.__cr58Token||"");
}
async function getToken(){const s=await db.auth.getSession();const token=s.data?.session?.access_token;if(!token)throw new Error("Your CrowRules session expired. Sign in again.");window.__cr58Token=token;return token;}
function renderRouteLinks(){
 if(!activeRoute){$("network58Links").textContent="Choose an approved or active route. The source relay joins the source event’s private production room; the destination endpoint is loaded into OBS.";return;}
 $("network58Links").textContent="Source: "+activeRoute.source_label+" · Destination OBS input: "+activeRoute.target_input_label+". Open the source relay on a signed-in production workstation, then create the target Browser Source in destination OBS.";
 $("network58CreateSource").disabled=!obsConnected;$("network58TakeProgram").disabled=!obsConnected;
}
async function openSourceRelay(){try{if(!activeRoute)throw new Error("Select an approved route first.");await getToken();const w=window.open(endpointUrl(activeRoute,"source"),"_blank");if(!w)throw new Error("The browser blocked the new tab. Allow pop-ups for this site.");w.opener=null;message("Source relay page opened. Keep it running on the source studio workstation.");}catch(e){message(e.message,true);}}
async function copySourceRelay(){try{if(!activeRoute)throw new Error("Select an approved route first.");await getToken();await navigator.clipboard.writeText(endpointUrl(activeRoute,"source"));message("Private source relay link copied. Treat it as a temporary access credential.");}catch(e){message(e.message,true);}}
function obsSend(type,data={}){
 if(!obsSocket||obsSocket.readyState!==WebSocket.OPEN)throw new Error("Destination OBS is not connected.");
 const id=String(++obsSeq);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{obsPending.delete(id);reject(new Error("OBS request timed out."));},9000);obsPending.set(id,{resolve,reject,timer});obsSocket.send(JSON.stringify({op:6,d:{requestType:type,requestId:id,requestData:data}}));});
}
async function sha256(v){const a=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(a)).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function connectObs(){
 try{if(obsSocket)obsSocket.close();const address=$("network58ObsAddress").value.trim();if(!/^wss?:\/\//i.test(address))throw new Error("Enter a valid ws:// or wss:// OBS WebSocket address.");
 obsSocket=new WebSocket(address);$("network58ObsStatus").textContent="Connecting to destination OBS…";
 obsSocket.onmessage=async ev=>{let m;try{m=JSON.parse(ev.data);}catch{return;}
 if(m.op===0){const identify={rpcVersion:1};if(m.d.authentication){const pass=$("network58ObsPassword").value;if(!pass){$("network58ObsStatus").textContent="OBS password required.";return;}identify.authentication=await sha256(await sha256(pass+m.d.authentication.salt)+m.d.authentication.challenge);}obsSocket.send(JSON.stringify({op:1,d:identify}));}
 else if(m.op===2){obsConnected=true;try{const x=await obsSend("GetSceneList");obsScenes=x.scenes||[];$("network58Scene").innerHTML=obsScenes.map(s=>'<option value="'+esc(s.sceneName)+'">'+esc(s.sceneName)+'</option>').join("");$("network58CreateSource").disabled=!activeRoute;$("network58TakeProgram").disabled=!activeRoute;$("network58ObsStatus").textContent="Destination OBS connected. Choose the destination scene."; }catch(e){$("network58ObsStatus").textContent=e.message;}}
 else if(m.op===7){const p=obsPending.get(m.d.requestId);if(p){clearTimeout(p.timer);obsPending.delete(m.d.requestId);if(m.d.requestStatus?.result)p.resolve(m.d.responseData||{});else p.reject(new Error(m.d.requestStatus?.comment||"OBS request failed"));}}
 };
 obsSocket.onerror=()=>{$("network58ObsStatus").textContent="OBS WebSocket failed. Check address, password, firewall, and OBS WebSocket settings.";obsConnected=false;};
 obsSocket.onclose=()=>{obsConnected=false;$("network58ObsStatus").textContent="Destination OBS disconnected.";for(const p of obsPending.values()){clearTimeout(p.timer);p.reject(new Error("OBS disconnected"));}obsPending.clear();$("network58CreateSource").disabled=true;$("network58TakeProgram").disabled=true;};
 }catch(e){$("network58ObsStatus").textContent=e.message;}
}
async function createTargetSource(){
 try{if(!activeRoute)throw new Error("Select an approved route first.");await getToken();const scene=$("network58Scene").value;if(!scene)throw new Error("Choose a destination OBS scene.");
 const inputName="CrowRules Network "+(studios.find(x=>x.id===activeRoute.target_studio_id)?.slug||"Feed");
 const url=endpointUrl(activeRoute,"target"),settings={url,width:1920,height:1080,fps:30,css:"html,body{margin:0;padding:0;background:#000;overflow:hidden;}video{width:100vw;height:100vh;object-fit:contain;background:#000;}#bridgeOverlay{display:none}.bridge-head{display:none}"};
 const list=await obsSend("GetInputList"),exists=(list.inputs||[]).some(x=>x.inputName===inputName);
 if(exists)await obsSend("SetInputSettings",{inputName,inputSettings:settings,overlay:true});
 else await obsSend("CreateInput",{sceneName:scene,inputName,inputKind:"browser_source",inputSettings:settings,sceneItemEnabled:true});
 const sceneItems=await obsSend("GetSceneItemList",{sceneName:scene});
 if(!(sceneItems.sceneItems||[]).some(x=>x.sourceName===inputName))await obsSend("CreateSceneItem",{sceneName:scene,sourceName:inputName,sceneItemEnabled:true});
 $("network58ObsStatus").textContent="Network Browser Source ready in "+scene+". Keep the source relay connected and wait for the live feed.";
 message("Destination network feed source created in OBS.");
 }catch(e){$("network58ObsStatus").textContent=e.message;message(e.message,true);}
}
async function takeProgram(){
 try{
  const scene=$("network58Scene").value;if(!scene||!activeRoute)throw new Error("Choose an approved route and destination scene.");
  const live=await db.from("podcast_documentary_festival_network_connections").select("side,connection_state,last_seen_at,frames_received").eq("route_id",activeRoute.id).order("last_seen_at",{ascending:false});
  if(live.error)throw live.error;
  for(const side of ["source","target"]){const endpoint=(live.data||[]).find(x=>x.side===side);if(!endpoint||endpoint.connection_state!=="connected"||Date.now()-new Date(endpoint.last_seen_at).getTime()>20000)throw new Error("The "+side+" endpoint is not currently connected. Wait for both studios to report healthy telemetry.");if(side==="target"&&Number(endpoint.frames_received||0)<1)throw new Error("The destination has not received a video frame yet. Check the source director's selected feed.");}
  await obsSend("SetCurrentProgramScene",{sceneName:scene});
  const h=await db.from("podcast_documentary_festival_program_handoffs").select("id,status").eq("festival_id",festivalId).eq("from_studio_id",activeRoute.source_studio_id).eq("to_studio_id",activeRoute.target_studio_id).eq("from_schedule_id",activeRoute.source_schedule_id).eq("to_schedule_id",activeRoute.target_schedule_id).in("status",["ready","initiated","accepted"]).limit(1);
  if(!h.error&&h.data?.[0])await db.from("podcast_documentary_festival_program_handoffs").update({status:"completed",accepted_by:user.id,updated_at:new Date().toISOString()}).eq("id",h.data[0].id);
  $("network58ObsStatus").textContent="Destination program switched to "+scene+". Source and destination WebRTC endpoints were healthy at handoff.";
  message("Director-controlled inter-studio program handoff completed in destination OBS.");
 }catch(e){message(e.message,true);}
}
async function refreshRoutes(){
 const r=await db.from("podcast_documentary_festival_camera_routes").select("*").eq("festival_id",festivalId).in("status",["approved","active"]).order("created_at",{ascending:false});
 if(r.error)throw r.error;routes=r.data||[];const s=$("network58Route"),old=s.value;s.innerHTML='<option value="">Select approved route</option>'+routes.map(x=>'<option value="'+esc(x.id)+'">'+esc(routeLabel(x))+'</option>').join("");if(routes.some(x=>x.id===old))s.value=old;activeRoute=routes.find(x=>x.id===s.value)||null;renderRouteLinks();
}
function renderTelemetry(rows){
 const box=$("network58Telemetry");if(!rows.length){box.innerHTML='<p class="muted">No bridge endpoints are reporting yet. Start the source relay and load the destination Browser Source to begin telemetry.</p>';return;}
 box.innerHTML=rows.map(x=>{const age=Math.max(0,Math.round((Date.now()-new Date(x.last_seen_at).getTime())/1000)),stale=age>25;return '<div class="record"><div><strong>'+esc(studios.find(s=>s.id===x.studio_id)?.name||"Studio")+' · '+esc(x.side.toUpperCase())+'</strong><p>'+esc(x.connection_state)+' / ICE '+esc(x.ice_state)+' · '+(x.rtt_ms==null?"RTT —":Math.round(x.rtt_ms)+" ms RTT")+' · '+(x.bitrate_kbps==null?"—":Math.round(x.bitrate_kbps)+" kbps")+' · '+Number(x.packets_lost||0)+' packets lost · '+age+'s ago</p></div><span class="status '+(stale?"offline":x.connection_state==="connected"?"live":"ready")+'">'+(stale?"stale":x.connection_state)+'</span></div>';}).join("");
}
async function refreshTelemetry(){
 if(!user)return;try{const r=await db.from("podcast_documentary_festival_network_connections").select("*").eq("festival_id",festivalId).order("last_seen_at",{ascending:false}).limit(30);if(r.error)throw r.error;renderTelemetry(r.data||[]);$("network58Notice").textContent=(r.data||[]).length+" endpoint telemetry record(s) · refreshed "+new Date().toLocaleTimeString();await detectFailures(r.data||[]);}catch(e){$("network58Notice").textContent="Telemetry unavailable: "+e.message;}
}
async function detectFailures(rows){
 for(const row of rows){const stale=Date.now()-new Date(row.last_seen_at).getTime()>30000,failed=["failed"].includes(row.connection_state);if(!stale&&!failed)continue;const route=await db.from("podcast_documentary_festival_camera_routes").select("status").eq("id",row.route_id).maybeSingle();if(route.error||!["approved","active"].includes(route.data?.status))continue;
 const title=failed?"Inter-studio media route failed":"Inter-studio endpoint heartbeat missing";
 const existing=await db.from("podcast_documentary_festival_network_incidents").select("id").eq("festival_id",festivalId).eq("studio_id",row.studio_id).eq("title",title).in("status",["open","investigating"]).limit(1);
 if(existing.error||existing.data?.length)continue;
 await db.from("podcast_documentary_festival_network_incidents").insert({festival_id:festivalId,studio_id:row.studio_id,schedule_id:row.schedule_id,severity:failed?"critical":"warning",category:"connectivity",title,details:"Automatically detected for "+row.side+" endpoint. Last heartbeat: "+row.last_seen_at+". Route: "+row.route_id,reported_by:user.id});
 }
}
function safeName(path){const raw=String(path||"recording.bin").split("/").pop()||"recording.bin";return raw.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);}
async function transferOne(row){
 if(transferBusy.has(row.id)||row.status==="handed_off"||!row.storage_bucket||!row.storage_path)return;
 transferBusy.add(row.id);renderArchiveRow(row,"Transferring…");
 try{
 if(row.storage_bucket!=="crowrules-podcast-studio")throw new Error("Automatic archive copy currently supports the private crowrules-podcast-studio bucket; this recording is in "+row.storage_bucket+".");
 const bucket=row.storage_bucket,dest=row.archive_path||("festival-archive/"+festivalId+"/"+row.recording_id+"/"+safeName(row.storage_path));
 if(!row.archive_path){const p=await db.from("podcast_documentary_festival_archive_handoffs").update({archive_bucket:bucket,archive_path:dest,transfer_error:null,updated_at:new Date().toISOString()}).eq("id",row.id);if(p.error)throw p.error;}
 const storage=db.storage.from(bucket),exists=await storage.exists(dest);
 if(!exists.data){const cp=await storage.copy(row.storage_path,dest);if(cp.error)throw cp.error;}
 const [src,dst]=await Promise.all([storage.info(row.storage_path),storage.info(dest)]);
 if(src.error)throw new Error("Source verification failed: "+src.error.message);if(dst.error)throw new Error("Archive verification failed: "+dst.error.message);
 const sourceSize=Number(src.data.size),destSize=Number(dst.data.size),sourceType=src.data.mimetype||src.data.contentType||"",destType=dst.data.mimetype||dst.data.contentType||"";
 if(!Number.isFinite(sourceSize)||sourceSize<=0||sourceSize!==destSize)throw new Error("Archive copy size verification failed.");
 if(sourceType&&destType&&sourceType!==destType)throw new Error("Archive copy MIME verification failed.");
 const etag=x=>String(x.data?.eTag||x.data?.etag||x.data?.metadata?.eTag||"").replaceAll('"',"");
 const a=etag(src),b=etag(dst);if(a&&b&&a!==b)throw new Error("Archive copy ETag verification failed.");
 const method=a&&b?"size_etag":"size_mime",patch={archive_bucket:bucket,archive_path:dest,verified_size_bytes:destSize,verified_etag:b||null,verification_method:method,transfer_error:null,transferred_at:new Date().toISOString(),handed_off_by:user.id,status:"handed_off",handoff_note:"Automatically copied to private festival archive and verified by "+method.replace("_"," + ")+".",updated_at:new Date().toISOString()};
 const done=await db.from("podcast_documentary_festival_archive_handoffs").update(patch).eq("id",row.id);if(done.error)throw done.error;
 }catch(e){await db.from("podcast_documentary_festival_archive_handoffs").update({status:"failed",transfer_error:e.message,updated_at:new Date().toISOString()}).eq("id",row.id);}
 finally{transferBusy.delete(row.id);await refreshArchiveQueue();}
}
function renderArchiveRow(row,override){
 const box=$("network58Archive");let item=box.querySelector('[data-archive="'+row.id+'"]');if(!item){item=document.createElement("div");item.className="record";item.dataset.archive=row.id;box.append(item);}
 const status=override||row.status;item.innerHTML='<div><strong>'+esc(row.title)+'</strong><p>'+esc(row.status)+' · '+(row.archive_path?"Archive: "+esc(row.archive_path):"Waiting for archive copy")+'</p><p class="muted">'+esc(row.transfer_error||row.handoff_note||"Pending automatic handoff")+'</p></div><span class="status '+(row.status==="handed_off"?"live":row.transfer_error?"offline":"ready")+'">'+esc(status)+'</span>';
}
async function refreshArchiveQueue(){
 const r=await db.from("podcast_documentary_festival_archive_handoffs").select("*").eq("festival_id",festivalId).order("created_at",{ascending:false}).limit(40);if(r.error){$("network58Archive").textContent="Archive queue unavailable: "+r.error.message;return;}
 const box=$("network58Archive");box.innerHTML="";(r.data||[]).forEach(x=>renderArchiveRow(x));if(!r.data?.length)box.innerHTML='<p class="muted">No recordings queued. New recordings are queued when the Network workspace synchronizes.</p>';
}
async function processArchiveQueue(manual=false){
 if(!user)return;const r=await db.from("podcast_documentary_festival_archive_handoffs").select("*").eq("festival_id",festivalId).in("status",["ready_for_handoff","awaiting_recording","failed"]).order("created_at",{ascending:true}).limit(10);
 if(r.error){message("Archive queue read failed: "+r.error.message,true);return;}
 const eligible=(r.data||[]).filter(x=>x.recording_id&&x.storage_bucket&&x.storage_path&&x.status!=="handed_off"&&(!x.transfer_error||manual||Date.now()-new Date(x.updated_at).getTime()>120000));
 if(!eligible.length){if(manual)message("No eligible private recordings are waiting for transfer.");await refreshArchiveQueue();return;}
 message("Automatically transferring "+eligible.length+" archive recording(s)…");for(const row of eligible)await transferOne(row);message("Archive transfer pass finished. Check per-record verification results below.");await refreshArchiveQueue();
}
async function init(){
 if(!db||!festivalId||!root)return;
 let observer;
 const attach=async()=>{
  if(!$("networkApp")?.querySelector(".network-hero")||$("phase558MasterControl"))return;
  observer?.disconnect();
  try{
   user=(await db.auth.getUser()).data?.user;if(!user)return;
   const f=await db.from("podcast_documentary_festivals").select("id,title,created_by").eq("id",festivalId).single();if(f.error)throw f.error;festival=f.data;
   const s=await db.from("podcast_documentary_festival_staff").select("user_id,role").eq("festival_id",festivalId);staff=s.data||[];
   const lead=festival.created_by===user.id||staff.some(x=>x.user_id===user.id&&leadRoles.includes(x.role));if(!lead)return;
   const st=await db.from("podcast_documentary_festival_studios").select("id,name,slug").eq("festival_id",festivalId);studios=st.data||[];
   panel();await refreshRoutes();await refreshTelemetry();await refreshArchiveQueue();await processArchiveQueue(false);
   pollTimer=setInterval(async()=>{await refreshTelemetry();await refreshArchiveQueue();await processArchiveQueue(false);},15000);
  }catch(e){console.warn("Phase 5.58 master control",e);const n=$("networkNotice");if(n)n.textContent="Phase 5.58 controls unavailable: "+e.message;}
 };
 observer=new MutationObserver(attach);observer.observe(root,{childList:true,subtree:true});await attach();
}
window.addEventListener("beforeunload",()=>{clearInterval(pollTimer);if(obsSocket)obsSocket.close();});
init();
})();