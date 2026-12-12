import { Room, RoomEvent } from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";
(()=>{'use strict';
const db=()=>window.CRDB,$=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user=null,broadcast=null,room=null,testStream=null,elapsed=0,tick=null,micOn=true,cameraOn=true,liveSession=null,egressJob=null,isCohost=false,inviteToken='',inviteSessionId='',inviteBroadcastId='',productionChannel=null,crewInviteToken='',callSheetChannel=null;
const set=(s,t)=>{const e=$(s);if(e)e.textContent=t};
const say=t=>set('[data-studio-message]',t);
const clock=()=>{elapsed++;set('[data-studio-clock]',new Date(elapsed*1000).toISOString().slice(11,19))};
async function invoke(name,body){const {data,error}=await db().functions.invoke(name,{body});if(error)throw error; if(data?.error)throw Error(data.error);return data}
async function load(){if(!db())throw Error('CrowRules database client is unavailable.');const {data,error}=await db().auth.getUser();if(error)throw error;user=data.user;if(!user){say('Please sign in to use Live Studio.');return}
set('[data-db-state]','Connected');
const params=new URLSearchParams(location.search);inviteToken=params.get('invite')||'';inviteSessionId=params.get('session_id')||'';inviteBroadcastId=params.get('broadcast_id')||'';

crewInviteToken=params.get('crew_invite')||'';
if(crewInviteToken){
 const grid=$('.cr-studio-grid');if(grid)grid.hidden=true;
 const panel=$('[data-crew-response-panel]');if(panel)panel.hidden=false;
 set('[data-crew-response-copy]','You have been invited to join a CrowRules Podcasting production team. Sign in with the invited email address ('+(user.email||'')+') to accept or decline.');
 say('Review your production invitation below. No team access is granted until you accept.');
 return;
}
isCohost=!!(inviteToken&&inviteSessionId&&inviteBroadcastId);
if(isCohost){$('[data-studio-form]').hidden=true;$('[data-studio-invite-panel]').hidden=true;$('[data-studio-start]').textContent='Join as co-host';say('You have a CrowRules co-host invitation. Join the live room when ready.');return}
const own=await db().from('podcast_creators').select('podcast_id').eq('user_id',user.id).eq('can_manage',true);
if(!own.error&&own.data?.length){const ids=own.data.map(x=>x.podcast_id);const q=await db().from('podcasts').select('id,title').in('id',ids).order('title');if(!q.error&&q.data?.length){$('[data-studio-shows]').innerHTML='<option value="">General creator broadcast</option>'+q.data.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>').join('')}}
say('Signed in as '+(user.email||'creator')+'. Add your broadcast details, test devices, then start your show.');
}
async function testDevices(){if(!navigator.mediaDevices?.getUserMedia)throw Error('This browser does not support camera and microphone access. Use HTTPS and a current browser.');testStream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});set('[data-camera-state]','Ready');set('[data-mic-state]','Ready');await runPreflight();const v=$('[data-studio-video]');v.srcObject=testStream;v.muted=true;await v.play().catch(()=>{});$('[data-studio-previewhint]').hidden=true;set('[data-camera-state]','Ready');set('[data-mic-state]','Ready');$('[data-studio-stoptest]').disabled=false;say('Camera and microphone test is running locally. You are not broadcasting.')}
function stopTest(){if(testStream){testStream.getTracks().forEach(t=>t.stop());testStream=null}const v=$('[data-studio-video]');if(!room)v.srcObject=null;$('[data-studio-stoptest]').disabled=true;if(!room){$('[data-studio-previewhint]').hidden=false;set('[data-camera-state]','Not checked');set('[data-mic-state]','Not checked')}}
async function saveDetails(){const f=$('[data-studio-form]'),d=new FormData(f),title=String(d.get('title')||'').trim();if(!title)throw Error('Enter a broadcast title.');if(broadcast){const {error}=await db().from('podcast_live_broadcasts').update({title,description:String(d.get('description')||'').trim()||null,podcast_id:String(d.get('podcast_id')||'')||null}).eq('id',broadcast.id).eq('user_id',user.id);if(error)throw error;return}const data=await invoke('podcast-live-broadcast',{action:'create',title,description:String(d.get('description')||'').trim(),podcast_id:String(d.get('podcast_id')||'')||null});broadcast=data.broadcast;
const {data:ls,error:le}=await db().from('podcast_live_sessions').insert({creator_id:user.id,podcast_id:String(d.get('podcast_id')||'')||null,title,description:String(d.get('description')||'').trim(),visibility:'unlisted',status:'created',broadcast_id:broadcast.id}).select('id').single();
if(le)throw le;liveSession=ls;const metadata={...(broadcast.metadata||{}),live_session_id:liveSession.id,transport:'livekit'};const {error:me}=await db().from('podcast_live_broadcasts').update({metadata}).eq('id',broadcast.id).eq('user_id',user.id);if(me)throw me;broadcast.metadata=metadata;
set('[data-broadcast-state]','Saved');$('[data-studio-invite-panel]').hidden=false;await refreshProduction();await loadProducerNotes();await loadProductionDesk();await loadCallSheet();say('Broadcast details saved. Your broadcast and private co-host room are ready.')}
async function start(){if(!user)throw Error('Sign in first.');if(testStream)stopTest();
if(isCohost){say('Validating your co-host invitation…');const token=await invoke('podcast-live-transport',{action:'token',broadcast_id:inviteBroadcastId,cohost_session_id:inviteSessionId,invite_token:inviteToken});await connectRoom(token);set('[data-broadcast-state]','LIVE');set('[data-transport-state]','Connected as co-host');set('[data-studio-status]','CO-HOST LIVE');$('[data-studio-status]').classList.add('live');$('[data-studio-start]').disabled=true;$('[data-studio-end]').disabled=false;$('[data-studio-mic]').disabled=false;$('[data-studio-camera]').disabled=false;elapsed=0;tick=setInterval(clock,1000);say('You joined as a co-host. Your microphone and camera are connected.');return}
if(!broadcast)await saveDetails();say('Preparing broadcast…');const prep=await invoke('podcast-live-broadcast',{action:'start',broadcast_id:broadcast.id});broadcast=prep.broadcast;set('[data-broadcast-state]','Preparing');
const token=await invoke('podcast-live-transport',{action:'token',broadcast_id:broadcast.id});
await connectRoom(token);
const live=await invoke('podcast-live-broadcast',{action:'live',broadcast_id:broadcast.id});broadcast=live.broadcast;
let recordingNotice='Recording was not started.';
try{const recording=await invoke('podcast-live-egress',{action:'start',broadcast_id:broadcast.id});egressJob=recording.job||null;recordingNotice=recording.reused?'Recording already running.':'Automatic recording started.'}catch(recordError){recordingNotice='Recording unavailable: '+recordError.message}
if(liveSession){const {error}=await db().from('podcast_live_sessions').update({status:'live',started_at:new Date().toISOString()}).eq('id',liveSession.id).eq('creator_id',user.id);if(error)throw error}
set('[data-transport-state]','Connected');set('[data-broadcast-state]','LIVE');set('[data-studio-status]','ON AIR');$('[data-studio-status]').classList.add('live');$('[data-studio-invite]').disabled=false;
$('[data-studio-start]').disabled=true;$('[data-studio-end]').disabled=false;$('[data-studio-mic]').disabled=false;$('[data-studio-camera]').disabled=false;
elapsed=0;tick=setInterval(clock,1000);say('You are live. Your browser is connected to the CrowRules LiveKit room. '+recordingNotice)}
async function connectRoom(token){room=new Room({adaptiveStream:true,dynacast:true});attachHealthEvents();room.on(RoomEvent.TrackSubscribed,track=>{if(track.kind==='video'){const v=$('[data-studio-video]');v.srcObject=null;track.attach(v);$('[data-studio-previewhint]').hidden=true}});room.on(RoomEvent.TrackUnsubscribed,track=>track.detach());room.on(RoomEvent.Disconnected,()=>{set('[data-transport-state]','Disconnected');refreshHealth()});await room.connect(token.server_url,token.token);await room.localParticipant.setMicrophoneEnabled(true);await room.localParticipant.setCameraEnabled(true);healthQuality='unknown';startHealthMonitor();for(const pub of room.localParticipant.videoTrackPublications.values()){if(pub.track){pub.track.attach($('[data-studio-video]'));$('[data-studio-previewhint]').hidden=true}}}
async function createInvite(){if(!liveSession||!broadcast)throw Error('Start your broadcast before inviting a co-host.');const raw=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');const {data,error}=await db().rpc('create_podcast_live_cohost_invite',{p_session_id:liveSession.id,p_token_hash:hash});if(error)throw error;const url=location.origin+location.pathname+'?broadcast_id='+encodeURIComponent(broadcast.id)+'&session_id='+encodeURIComponent(liveSession.id)+'&invite='+raw;const field=$('[data-studio-invite-url]');field.value=url;field.hidden=false;try{await navigator.clipboard.writeText(url);set('[data-studio-invite-status]','One-time co-host link copied. It expires in 15 minutes.')}catch{set('[data-studio-invite-status]','Invitation created. Copy the link shown above; it expires in 15 minutes.')}}
async function end(){if(isCohost){clearInterval(tick);if(room){room.disconnect();room=null}clearInterval(healthTimer);refreshHealth();set('[data-transport-state]','Disconnected');set('[data-studio-status]','LEFT ROOM');$('[data-studio-status]').classList.remove('live');$('[data-studio-start]').disabled=true;$('[data-studio-start]').textContent='Invitation already used';$('[data-studio-end]').disabled=true;$('[data-studio-mic]').disabled=true;$('[data-studio-camera]').disabled=true;say('You left the co-host room. The host broadcast is still running.');return}if(!broadcast)return;clearInterval(tick);try{let recordingNotice='';try{const stopped=await invoke('podcast-live-egress',{action:'stop',broadcast_id:broadcast.id});recordingNotice=stopped.job?'Recording stop requested.':'No active recording job.'}catch(recordError){recordingNotice='Recording stop request failed: '+recordError.message}if(room){room.disconnect();room=null}const data=await invoke('podcast-live-broadcast',{action:'end',broadcast_id:broadcast.id});broadcast=data.broadcast;if(liveSession)await db().from('podcast_live_sessions').update({status:'ended',ended_at:new Date().toISOString()}).eq('id',liveSession.id).eq('creator_id',user.id);set('[data-broadcast-state]',broadcast.status==='replay_ready'?'Replay ready':'Processing');say('Broadcast ended. '+recordingNotice+' Replay status: '+(broadcast.status||'processing')+'.');await loadReplayCenter()}catch(e){say('Broadcast ended locally, but the server could not finalize it: '+e.message)}finally{set('[data-transport-state]','Disconnected');$('[data-studio-invite]').disabled=true;set('[data-studio-status]','STUDIO READY');$('[data-studio-status]').classList.remove('live');$('[data-studio-start]').disabled=false;$('[data-studio-end]').disabled=true;$('[data-studio-mic]').disabled=true;$('[data-studio-camera]').disabled=true;const v=$('[data-studio-video]');v.srcObject=null;$('[data-studio-previewhint]').hidden=false}}
async function toggleMic(){if(!room)return;micOn=!micOn;await room.localParticipant.setMicrophoneEnabled(micOn);$('[data-studio-mic]').textContent=micOn?'Mute microphone':'Unmute microphone'}
async function toggleCamera(){if(!room)return;cameraOn=!cameraOn;await room.localParticipant.setCameraEnabled(cameraOn);$('[data-studio-camera]').textContent=cameraOn?'Turn camera off':'Turn camera on';if(!cameraOn){$('[data-studio-video]').srcObject=null;$('[data-studio-previewhint]').hidden=false}}


let healthTimer=null,healthQuality='unknown',healthReconnects=0;
function healthLine(key,value,detail=''){const el=$('[data-health-'+key+']');if(el)el.textContent=value;const sub=$('[data-health-'+key+'-detail]');if(sub)sub.textContent=detail}
function refreshHealth(){
 const online=navigator.onLine,connected=!!room&&room.state==='connected';
 healthLine('network',online?'Online':'Offline',navigator.connection?.effectiveType?('Browser network: '+navigator.connection.effectiveType):'Browser network status');
 healthLine('transport',connected?'Connected':room?'Reconnecting':'Not connected',room?('Room state: '+room.state):'Start a broadcast to connect');
 healthLine('quality',healthQuality==='unknown'?(connected?'Awaiting stats':'Not available'):String(healthQuality).replace(/^./,c=>c.toUpperCase()),healthReconnects?healthReconnects+' reconnect event(s) this session':'Connection quality reported by LiveKit');
 const remote=room?room.remoteParticipants.size:0;
 healthLine('crew',String(remote),remote+' remote participant(s) connected to this room');
 const tracks=room?.localParticipant?.trackPublications;
 const audio=tracks?[...tracks.values()].some(p=>p.kind==='audio'&&p.track&&!p.isMuted):false;
 const video=tracks?[...tracks.values()].some(p=>p.kind==='video'&&p.track&&!p.isMuted):false;
 healthLine('mic',audio?'Publishing':'Not publishing',audio?'Microphone track is active':(room?'No active microphone publication':'Connect to check'));
 healthLine('camera',video?'Publishing':'Not publishing',video?'Camera track is active':(room?'No active camera publication':'Connect to check'));
 const warnings=[];
 if(!online)warnings.push('This device reports no internet connection.');
 if(room&&room.state!=='connected')warnings.push('Live room is not fully connected.');
 if(connected&&healthQuality==='poor')warnings.push('LiveKit reports poor connection quality. Check Wi-Fi or move closer to your router.');
 if(connected&&healthQuality==='lost')warnings.push('LiveKit reports a lost connection.');
 if(connected&&!audio)warnings.push('Your microphone is not currently publishing audio.');
 if(connected&&!video)warnings.push('Your camera is not currently publishing video.');
 const box=$('[data-health-warnings]');
 if(box)box.innerHTML=warnings.length?warnings.map(w=>'<p class="cr-health-warning">'+esc(w)+'</p>').join(''):'<p class="cr-health-good">No active warnings detected.</p>';
 const summary=$('[data-health-summary]');
 if(summary)summary.textContent=warnings.length?'Check '+warnings.length+' item(s) before continuing.':'System checks look good.';
}
function startHealthMonitor(){clearInterval(healthTimer);refreshHealth();healthTimer=setInterval(refreshHealth,5000)}
function attachHealthEvents(){
 if(!room)return;
 const on=(event,fn)=>{if(event)room.on(event,fn)};
 on(RoomEvent.ConnectionQualityChanged,(quality)=>{healthQuality=String(quality);refreshHealth()});
 on(RoomEvent.Reconnecting,()=>{healthReconnects++;refreshHealth()});
 on(RoomEvent.Reconnected,()=>{healthQuality='unknown';refreshHealth()});
 on(RoomEvent.ParticipantConnected,refreshHealth);
 on(RoomEvent.ParticipantDisconnected,refreshHealth);
 on(RoomEvent.LocalTrackPublished,refreshHealth);
 on(RoomEvent.LocalTrackUnpublished,refreshHealth);
 on(RoomEvent.TrackMuted,refreshHealth);
 on(RoomEvent.TrackUnmuted,refreshHealth);
}
async function runPreflight(){
 const checks=[];
 checks.push(['Secure context',window.isSecureContext?'Ready':'Requires HTTPS']);
 checks.push(['Internet',navigator.onLine?'Online':'Offline']);
 try{const devices=await navigator.mediaDevices.enumerateDevices();checks.push(['Camera device',devices.some(d=>d.kind==='videoinput')?'Found':'No camera detected']);checks.push(['Microphone device',devices.some(d=>d.kind==='audioinput')?'Found':'No microphone detected'])}catch(e){checks.push(['Device scan','Permission or browser restriction'])}
 const out=$('[data-health-preflight]');
 if(out)out.innerHTML=checks.map(([a,b])=>'<div class="cr-device-row"><span>'+esc(a)+'</span><b>'+esc(b)+'</b></div>').join('');
 refreshHealth();
}
async function refreshProduction(){if(!broadcast)return;const q=await db().from('podcast_live_show_cards').select('*').eq('broadcast_id',broadcast.id).in('card_type',['segment','overlay','scene']).order('created_at',{ascending:true});if(q.error)throw q.error;await loadProductionDesk();const segments=(q.data||[]).filter(x=>x.card_type==='segment');const activeScene=(q.data||[]).find(x=>x.card_type==='scene'&&x.is_active);const sceneStatus=$('[data-scene-current]');if(sceneStatus)sceneStatus.textContent=activeScene?activeScene.title:'Main stage';const lower=(q.data||[]).filter(x=>x.card_type==='overlay'&&x.is_active);const list=$('[data-rundown-list]');if(list)list.innerHTML=segments.map((x,i)=>'<article class="cr-rundown-item"><div><small>SEGMENT '+(i+1)+'</small><b>'+esc(x.title)+'</b><p>'+esc(x.body||'')+'</p></div><button type="button" data-rundown-activate="'+esc(x.id)+'">'+(x.is_active?'ON AIR':'Set active')+'</button></article>').join('')||'<p class="cr-studio-muted">Add your first segment to build the rundown.</p>';const active=segments.find(x=>x.is_active);set('[data-current-segment]',active?active.title:'No segment selected');const lt=lower[0],banner=$('[data-lower-third-preview]');if(banner){banner.hidden=!lt;banner.innerHTML=lt?'<strong>'+esc(lt.title)+'</strong><span>'+esc(lt.body||'')+'</span>':''}}
async function addRundownSegment(e){e.preventDefault();if(!broadcast)throw Error('Save broadcast details before building the rundown.');const f=e.currentTarget,d=new FormData(f),title=String(d.get('title')||'').trim(),body=String(d.get('body')||'').trim();if(!title)throw Error('Enter a segment title.');const {error}=await db().from('podcast_live_show_cards').insert({broadcast_id:broadcast.id,card_type:'segment',title,body:body||null,payload:{duration_minutes:Number(d.get('duration')||0)},is_active:false,created_by:user.id});if(error)throw error;f.reset();await refreshProduction();set('[data-production-status]','Segment added to rundown.')}
async function addLowerThird(e){e.preventDefault();if(!broadcast)throw Error('Save broadcast details before adding a lower third.');const f=e.currentTarget,d=new FormData(f),title=String(d.get('name')||'').trim(),body=String(d.get('role')||'').trim();if(!title)throw Error('Enter a name for the lower third.');const {error:off}=await db().from('podcast_live_show_cards').update({is_active:false}).eq('broadcast_id',broadcast.id).eq('card_type','overlay');if(off)throw off;const {error}=await db().from('podcast_live_show_cards').insert({broadcast_id:broadcast.id,card_type:'overlay',title,body:body||null,payload:{style:'lower-third'},is_active:true,created_by:user.id});if(error)throw error;f.reset();await refreshProduction();set('[data-production-status]','Lower third updated.')}
async function saveProducerNote(e){e.preventDefault();if(!broadcast)throw Error('Save broadcast details before adding producer notes.');const f=e.currentTarget,d=new FormData(f),note=String(d.get('note')||'').trim();if(!note)return;const {error}=await db().from('podcast_live_producer_notes').insert({broadcast_id:broadcast.id,created_by:user.id,note,is_pinned:d.get('pinned')==='on'});if(error)throw error;f.reset();await loadProducerNotes();set('[data-production-status]','Producer note saved privately.')}
async function loadProducerNotes(){if(!broadcast)return;const q=await db().from('podcast_live_producer_notes').select('id,note,is_pinned,created_at').eq('broadcast_id',broadcast.id).order('is_pinned',{ascending:false}).order('created_at',{ascending:false}).limit(30);if(q.error)throw q.error;const el=$('[data-producer-notes]');if(el)el.innerHTML=(q.data||[]).map(n=>'<article class="cr-producer-note"><p>'+esc(n.note)+'</p><small>'+(n.is_pinned?'PINNED · ':'')+new Date(n.created_at).toLocaleString()+'</small><button type="button" data-note-delete="'+esc(n.id)+'">Delete</button></article>').join('')||'<p class="cr-studio-muted">Private production notes will appear here.</p>'}
let segmentTimer=null,segmentRemaining=600;
function renderSegmentTimer(){const el=$('[data-segment-timer]');if(!el)return;el.textContent=String(Math.floor(segmentRemaining/60)).padStart(2,'0')+':'+String(segmentRemaining%60).padStart(2,'0')}
function startSegmentTimer(){const mins=Math.max(1,Math.min(180,Number($('[data-segment-minutes]').value)||10));segmentRemaining=mins*60;clearInterval(segmentTimer);renderSegmentTimer();segmentTimer=setInterval(()=>{if(segmentRemaining>0){segmentRemaining--;renderSegmentTimer()}else{clearInterval(segmentTimer);set('[data-production-status]','Segment timer complete.')}},1000)}

async function switchAudienceScene(e){e.preventDefault();if(!broadcast)throw Error('Save broadcast details before changing the audience scene.');const f=e.currentTarget,d=new FormData(f),scene=String(d.get('scene')||'stage'),label=String(d.get('label')||'').trim();const {error:off}=await db().from('podcast_live_show_cards').update({is_active:false}).eq('broadcast_id',broadcast.id).eq('card_type','scene');if(off)throw off;const {error}=await db().from('podcast_live_show_cards').insert({broadcast_id:broadcast.id,card_type:'scene',title:label||({stage:'Main stage',interview:'Interview',gallery:'Panel gallery',focus:'Speaker focus'}[scene]),body:'',payload:{scene},is_active:true,created_by:user.id});if(error)throw error;await refreshProduction();set('[data-production-status]','Audience scene switched. Viewers receive the change in real time.')}


let callSheet=null,callDragId=null;
async function loadCallSheet(){
 if(!broadcast)return;
 const owner=broadcast.user_id===user.id;
 const q=await db().from('podcast_live_call_sheets').select('*').eq('broadcast_id',broadcast.id).maybeSingle();if(q.error)throw q.error;
 callSheet=q.data;
 if(callSheet&&!callSheetChannel){callSheetChannel=db().channel('cr-call-sheet-'+callSheet.id).on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_call_sheet_items',filter:'call_sheet_id=eq.'+callSheet.id},()=>loadCallSheet().catch(e=>set('[data-call-sheet-status]',e.message))).on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_call_sheet_completions'},()=>loadCallSheet().catch(e=>set('[data-call-sheet-status]',e.message))).subscribe();}
 const form=$('[data-call-sheet-form]'),itemForm=$('[data-call-item-form]');
 if(form){form.hidden=!owner;if(callSheet){form.elements.scheduled_start.value=callSheet.scheduled_start?new Date(callSheet.scheduled_start).toISOString().slice(0,16):'';form.elements.timezone.value=callSheet.timezone||'America/Los_Angeles';form.elements.location.value=callSheet.location||'';form.elements.production_notes.value=callSheet.production_notes||'';}}
 if(itemForm)itemForm.hidden=!owner;
 if(!callSheet){set('[data-call-sheet-status]','No call sheet has been prepared yet.');const list=$('[data-call-sheet-items]');if(list)list.innerHTML='<p class="cr-studio-muted">The host can create the production call sheet.</p>';return;}
 const items=await db().from('podcast_live_call_sheet_items').select('*').eq('call_sheet_id',callSheet.id).order('sort_order').order('created_at');if(items.error)throw items.error;
 const completions=await db().from('podcast_live_call_sheet_completions').select('item_id,user_id,is_complete').in('item_id',(items.data||[]).map(x=>x.id).length?(items.data||[]).map(x=>x.id):['00000000-0000-0000-0000-000000000000']);if(completions.error)throw completions.error;
 const done=new Map((completions.data||[]).map(x=>[x.item_id+':'+x.user_id,x.is_complete]));
 const crew=await db().from('podcast_live_production_crew').select('user_id,role').eq('broadcast_id',broadcast.id);if(crew.error)throw crew.error;
 const ids=[broadcast.user_id,...(crew.data||[]).map(x=>x.user_id)];
 const profiles=ids.length?await db().from('podcast_member_profiles').select('user_id,display_name,username').in('user_id',ids):{data:[],error:null};if(profiles.error)throw profiles.error;
 const names=new Map((profiles.data||[]).map(p=>[p.user_id,p.display_name||p.username||'Crew member']));
 const ready=(items.data||[]).filter(i=>i.item_type==='checklist');
 const completed=ready.filter(i=>done.get(i.id+':'+user.id)).length;
 const readiness=ready.length?Math.round(completed/ready.length*100):0;
 set('[data-call-sheet-status]',(items.data||[]).length+' items · '+completed+'/'+ready.length+' checklist items completed by you');
 set('[data-call-stat-total]',String((items.data||[]).length));
 set('[data-call-stat-ready]',readiness+'%');
 set('[data-call-stat-assigned]',String((items.data||[]).filter(i=>i.assigned_user).length));
 const startAt=callSheet.scheduled_start?new Date(callSheet.scheduled_start):null;
 const delta=startAt?startAt.getTime()-Date.now():null;
 set('[data-call-countdown]',delta===null?'Not scheduled':delta>0?Math.floor(delta/86400000)+'d '+String(Math.floor(delta/3600000)%24).padStart(2,'0')+'h '+String(Math.floor(delta/60000)%60).padStart(2,'0')+'m':'CALL TIME REACHED');
 set('[data-call-location]',callSheet.location||'Location not set');
 const timeline=$('[data-call-timeline]');
 if(timeline){const sorted=[...(items.data||[])].sort((a,b)=>{if(a.scheduled_at&&b.scheduled_at)return new Date(a.scheduled_at)-new Date(b.scheduled_at);if(a.scheduled_at)return -1;if(b.scheduled_at)return 1;return a.sort_order-b.sort_order;});timeline.innerHTML=sorted.map((i,n)=>'<div class="cr-call-timeline-row"><span class="cr-call-time">'+(i.scheduled_at?new Date(i.scheduled_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'ORDER '+(n+1))+'</span><span class="cr-call-timeline-dot"></span><div><b>'+esc(i.title)+'</b><small>'+esc(i.item_type.toUpperCase())+'</small></div></div>').join('')||'<p class="cr-studio-muted">Your show timeline will appear here.</p>';}

 const list=$('[data-call-sheet-items]');
 if(list)list.innerHTML=(items.data||[]).map(i=>{
  const mineDone=!!done.get(i.id+':'+user.id),assignee=i.assigned_user?names.get(i.assigned_user)||'Assigned crew':'Unassigned';
  const people=ids.map(id=>{const state=done.get(i.id+':'+id);return '<span class="cr-call-person">'+esc(names.get(id)||'Crew')+': '+(state?'Ready':'Pending')+'</span>'}).join('');
  return '<article class="cr-call-item" draggable="'+(owner?'true':'false')+'" data-call-drag="'+esc(i.id)+'"><div class="cr-call-item-head"><div><small>'+esc(i.item_type.toUpperCase())+(i.assigned_user?' · '+esc(assignee.toUpperCase()):'')+'</small><b>'+esc(i.title)+'</b>'+(i.details?'<p>'+esc(i.details)+'</p>':'')+(i.scheduled_at?'<p>'+new Date(i.scheduled_at).toLocaleString()+'</p>':'')+'</div>'+(i.item_type==='checklist'?'<label class="cr-call-check"><input type="checkbox" data-call-complete="'+esc(i.id)+'" '+(mineDone?'checked':'')+'> I am ready</label>':'')+(owner?'<button type="button" data-call-delete="'+esc(i.id)+'">Remove</button>':'')+'</div><div class="cr-call-people">'+people+'</div></article>';
 }).join('')||'<p class="cr-studio-muted">No call sheet items yet.</p>';
 if(list&&owner){list.querySelectorAll('[data-call-drag]').forEach(card=>{
 card.addEventListener('dragstart',e=>{callDragId=card.dataset.callDrag;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',callDragId);card.classList.add('is-dragging')});
 card.addEventListener('dragend',()=>card.classList.remove('is-dragging'));
 card.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move'});
 card.addEventListener('drop',async e=>{e.preventDefault();const target=card.dataset.callDrag,source=e.dataTransfer.getData('text/plain')||callDragId;if(!source||source===target)return;const rows=Array.from(list.querySelectorAll('[data-call-drag]'));const ids=rows.map(x=>x.dataset.callDrag);const from=ids.indexOf(source),to=ids.indexOf(target);if(from<0||to<0)return;ids.splice(to,0,ids.splice(from,1)[0]);try{for(let n=0;n<ids.length;n++){const {error}=await db().from('podcast_live_call_sheet_items').update({sort_order:(n+1)*10}).eq('id',ids[n]).eq('call_sheet_id',callSheet.id);if(error)throw error;}await loadCallSheet();set('[data-production-status]','Rundown order updated.')}catch(err){set('[data-production-status]',err.message)}});
 });}
 const assign=$('[data-call-assignee]');if(assign)assign.innerHTML='<option value="">Unassigned</option>'+ids.map(id=>'<option value="'+esc(id)+'">'+esc(names.get(id)||'Crew member')+'</option>').join('');
}
async function saveCallSheet(e){
 e.preventDefault();if(!broadcast||broadcast.user_id!==user.id)throw Error('Only the host can edit the call sheet.');
 const d=new FormData(e.currentTarget),start=String(d.get('scheduled_start')||'');
 const payload={broadcast_id:broadcast.id,created_by:user.id,scheduled_start:start?new Date(start).toISOString():null,timezone:String(d.get('timezone')||'America/Los_Angeles'),location:String(d.get('location')||'').trim()||null,production_notes:String(d.get('production_notes')||'').trim()||null,updated_at:new Date().toISOString()};
 const {error}=await db().from('podcast_live_call_sheets').upsert(payload,{onConflict:'broadcast_id'});if(error)throw error;
 await loadCallSheet();set('[data-production-status]','Production call sheet saved.');
}
async function addCallItem(e){
 e.preventDefault();if(!callSheet||broadcast.user_id!==user.id)throw Error('Save the call sheet first.');const d=new FormData(e.currentTarget),title=String(d.get('title')||'').trim();if(!title)throw Error('Enter an item title.');
 const {error}=await db().from('podcast_live_call_sheet_items').insert({call_sheet_id:callSheet.id,item_type:String(d.get('item_type')||'checklist'),title,details:String(d.get('details')||'').trim()||null,scheduled_at:d.get('scheduled_at')?new Date(String(d.get('scheduled_at'))).toISOString():null,assigned_user:String(d.get('assigned_user')||'')||null,created_by:user.id,sort_order:Date.now()});if(error)throw error;e.currentTarget.reset();await loadCallSheet();set('[data-production-status]','Call sheet item added.');
}
async function toggleCallCompletion(id,checked){
 if(!user||!callSheet)throw Error('Open a broadcast call sheet first.');
 const {error}=await db().from('podcast_live_call_sheet_completions').upsert({item_id:id,user_id:user.id,is_complete:checked,updated_at:new Date().toISOString()},{onConflict:'item_id,user_id'});if(error)throw error;await loadCallSheet();
}

async function loadProductionDesk(){
 if(!broadcast)return;
 if(!productionChannel){productionChannel=db().channel('cr-production-desk-'+broadcast.id).on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_production_messages',filter:'broadcast_id=eq.'+broadcast.id},()=>loadProductionDesk().catch(e=>set('[data-production-status]',e.message))).on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_production_crew',filter:'broadcast_id=eq.'+broadcast.id},()=>loadProductionDesk().catch(e=>set('[data-production-status]',e.message))).on('postgres_changes',{event:'*',schema:'public',table:'podcast_live_crew_availability',filter:'broadcast_id=eq.'+broadcast.id},()=>loadProductionDesk().catch(e=>set('[data-production-status]',e.message))).subscribe();}
 const mine=await db().from('podcast_live_production_crew').select('id,user_id,role,created_at').eq('broadcast_id',broadcast.id).order('created_at');
 if(mine.error)throw mine.error;
 const owner=broadcast.user_id===user.id;
 const form=$('[data-crew-form]');if(form)form.hidden=!owner;
 const ids=(mine.data||[]).map(m=>m.user_id);
 const prof=ids.length?await db().from('podcast_member_profiles').select('user_id,display_name,username,avatar_url').in('user_id',ids):{data:[],error:null};
 if(prof.error)throw prof.error;const profiles=new Map((prof.data||[]).map(p=>[p.user_id,p]));
 const list=$('[data-crew-list]');
 if(list)list.innerHTML=(mine.data||[]).map(m=>{const p=profiles.get(m.user_id)||{};const name=p.display_name||p.username||'CrowRules creator';return '<article class="cr-rundown-item"><div><b>'+esc(name)+' · '+esc(m.role.toUpperCase())+'</b><p>'+(p.username?'@'+esc(p.username):'Production teammate')+'</p></div>'+(owner?'<button type="button" data-crew-remove="'+esc(m.id)+'">Remove</button>':'')+'</article>'}).join('')||'<p class="cr-studio-muted">No production teammates assigned yet.</p>';
 const pending=$('[data-crew-pending]');
 if(pending){
  if(owner){
   const invites=await db().from('podcast_live_production_invites').select('id,invite_email,role,status,expires_at,created_at').eq('broadcast_id',broadcast.id).eq('status','pending').order('created_at',{ascending:false});
   if(invites.error)throw invites.error;
   pending.innerHTML=(invites.data||[]).map(i=>'<article class="cr-rundown-item"><div><b>'+esc(i.invite_email)+' · '+esc(i.role.toUpperCase())+'</b><p>Expires '+new Date(i.expires_at).toLocaleString()+'</p></div><button type="button" data-crew-cancel="'+esc(i.id)+'">Cancel</button></article>').join('')||'<p class="cr-studio-muted">No pending invitations.</p>';
  }else{pending.innerHTML='';}
 }
 const availability=await db().from('podcast_live_crew_availability').select('user_id,availability,note,updated_at').eq('broadcast_id',broadcast.id);
 if(availability.error)throw availability.error;
 const availabilityMap=new Map((availability.data||[]).map(a=>[a.user_id,a]));
 const availForm=$('[data-crew-availability-form]');
 if(availForm){
  const mineAvail=availabilityMap.get(user.id);
  if(mineAvail){availForm.elements.availability.value=mineAvail.availability;availForm.elements.note.value=mineAvail.note||'';}
 }
 const roster=$('[data-crew-availability-list]');
 if(roster){
  const rosterIds=[...new Set([broadcast.user_id,...ids])];
  const rosterProfiles=rosterIds.length?await db().from('podcast_member_profiles').select('user_id,display_name,username').in('user_id',rosterIds):{data:[],error:null};
  if(rosterProfiles.error)throw rosterProfiles.error;
  const names=new Map((rosterProfiles.data||[]).map(p=>[p.user_id,p.display_name||p.username||'Crew member']));
  roster.innerHTML=rosterIds.map(id=>{const a=availabilityMap.get(id),status=a?a.availability:'no response',label=id===broadcast.user_id?'Host':(mine.data||[]).find(m=>m.user_id===id)?.role||'Crew';return '<article class="cr-rundown-item"><div><b>'+esc(names.get(id)||'Production teammate')+' · '+esc(String(label).toUpperCase())+'</b><p>'+esc(status.toUpperCase())+(a&&a.note?' · '+esc(a.note):'')+'</p></div></article>'}).join('')||'<p class="cr-studio-muted">No production crew yet.</p>';
 }
 const msgs=await db().from('podcast_live_production_messages').select('id,sender_id,message,cue_type,created_at').eq('broadcast_id',broadcast.id).order('created_at',{ascending:false}).limit(30);
 if(msgs.error)throw msgs.error;
 const out=$('[data-crew-messages]');
 if(out)out.innerHTML=(msgs.data||[]).map(m=>'<article class="cr-producer-note"><small>'+esc(m.cue_type.toUpperCase())+' · '+new Date(m.created_at).toLocaleTimeString()+' · '+esc(m.sender_id===user.id?'You':m.sender_id)+'</small><p>'+esc(m.message)+'</p></article>').join('')||'<p class="cr-studio-muted">Private production channel is ready.</p>';
}
async function addProductionCrew(e){
 e.preventDefault();if(!broadcast||broadcast.user_id!==user.id)throw Error('Only the broadcast owner can invite production teammates.');
 const d=new FormData(e.currentTarget),email=String(d.get('email')||'').trim(),role=String(d.get('role')||'producer');
 const {data,error}=await db().rpc('create_podcast_live_production_invite',{p_broadcast_id:broadcast.id,p_email:email,p_role:role});
 if(error)throw error;
 const url=new URL(location.href);url.search='';url.searchParams.set('crew_invite',data.token);
 const field=$('[data-crew-invite-url]');field.value=url.toString();field.hidden=false;
 try{await navigator.clipboard.writeText(url.toString());set('[data-crew-invite-status]','Invitation link copied. It is valid for seven days and only the invited email can accept it.')}catch{set('[data-crew-invite-status]','Invitation created. Copy the link above and send it to the invited teammate.')}
 e.currentTarget.reset();await loadProductionDesk();set('[data-production-status]','Production invitation created.');
}
async function respondToCrewInvite(action){
 if(!crewInviteToken)throw Error('This invitation link is missing its token.');
 const rpc=action==='accept'?'accept_podcast_live_production_invite':'decline_podcast_live_production_invite';
 const {data,error}=await db().rpc(rpc,{p_token:crewInviteToken});if(error)throw error;
 const panel=$('[data-crew-response-panel]');if(panel)panel.hidden=true;
 const grid=$('.cr-studio-grid');if(grid)grid.hidden=false;
 if(action==='accept'){
  const q=await db().from('podcast_live_broadcasts').select('id,title,user_id').eq('id',data.broadcast_id).single();if(q.error)throw q.error;
  broadcast=q.data;set('[data-production-status]','Invitation accepted. Your role is '+data.role+'.');
  await loadProductionDesk();await loadCallSheet();say('You joined the production team as '+data.role+'.');
 }else{say('You declined the production invitation. No team access was granted.');}
 history.replaceState({},'',location.pathname);
}
async function cancelCrewInvite(id){
 const {error}=await db().rpc('cancel_podcast_live_production_invite',{p_invite_id:id});if(error)throw error;
 await loadProductionDesk();set('[data-production-status]','Pending invitation cancelled.');
}
async function saveCrewAvailability(e){
 e.preventDefault();if(!broadcast)throw Error('Open or save a broadcast first.');
 const d=new FormData(e.currentTarget),availability=String(d.get('availability')||'tentative'),note=String(d.get('note')||'').trim();
 const {error}=await db().from('podcast_live_crew_availability').upsert({broadcast_id:broadcast.id,user_id:user.id,availability,note:note||null,updated_at:new Date().toISOString()},{onConflict:'broadcast_id,user_id'});
 if(error)throw error;await loadProductionDesk();set('[data-production-status]','Your availability has been updated.');
}
async function sendProductionMessage(e){
 e.preventDefault();if(!broadcast)throw Error('Save broadcast details first.');
 const d=new FormData(e.currentTarget),message=String(d.get('message')||'').trim();if(!message)return;
 const {error}=await db().from('podcast_live_production_messages').insert({broadcast_id:broadcast.id,sender_id:user.id,message,cue_type:String(d.get('cue_type')||'message')});
 if(error)throw error;e.currentTarget.reset();await loadProductionDesk();set('[data-production-status]','Private production message sent.');
}


const replayStatusLabel=s=>({scheduled:'Scheduled',preparing:'Preparing',live:'Live now',ending:'Ending',processing:'Replay processing',replay_ready:'Replay ready',published:'Published',failed:'Failed',cancelled:'Cancelled'}[s]||'Status unavailable');
function formatDuration(value){const n=Math.max(0,Number(value)||0);return Math.floor(n/3600)+'h '+String(Math.floor(n%3600/60)).padStart(2,'0')+'m '+String(n%60).padStart(2,'0')+'s'}
async function loadReplayCenter(){
 if(!user)return;
 const el=$('[data-replay-list]');if(!el)return;
 el.innerHTML='<p class="cr-studio-muted">Loading your broadcast archive…</p>';
 const q=await db().from('podcast_live_broadcasts').select('id,title,status,provider,playback_url,playback_hls_url,started_at,ended_at,duration_seconds,peak_viewers,total_viewers,egress_id,replay_episode_id,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(20);
 if(q.error)throw q.error;
 const rows=q.data||[];
 const jobsQuery=rows.length?await db().from('podcast_live_egress_jobs').select('broadcast_id,egress_id,status,mp4_url,hls_url,error').in('broadcast_id',rows.map(x=>x.id)):{data:[],error:null};
 if(jobsQuery.error)throw jobsQuery.error;
 const jobs=new Map((jobsQuery.data||[]).map(j=>[j.broadcast_id,j]));
 set('[data-replay-count]',String(rows.length));
 el.innerHTML=rows.map(x=>{
  const job=jobs.get(x.id);
  const url=[job?.mp4_url,x.playback_url,job?.hls_url,x.playback_hls_url].find(v=>typeof v==='string'&&/^https?:\/\//i.test(v));
  const published=x.replay_episode_id?'Episode linked':'Not linked to an episode';
  const recording=job?.status|| (x.egress_id?'Submitted':'Not started');
  const retry=job&&['failed','aborted','limit_reached'].includes(job.status)&&x.status==='live'?'<button type="button" class="secondary" data-egress-retry="'+esc(x.id)+'">Retry recording</button>':'';
  const recover=job&&['complete','limit_reached'].includes(job.status)&&!x.replay_episode_id?'<button type="button" class="secondary" data-replay-recover="'+esc(x.id)+'">Recover replay</button>':'';
  const progress=job?.status==='starting'?'Waiting for LiveKit to start':job?.status==='active'?'Recording in progress':job?.status==='ending'?'Finalizing recording':job?.status==='complete'?'Recording complete':job?.status==='failed'?'Recording failed':job?.status==='aborted'?'Recording aborted':job?.status==='limit_reached'?'Recording limit reached':'';
  return '<article class="cr-replay-item"><div class="cr-replay-head"><strong>'+esc(x.title||'Untitled broadcast')+'</strong><span class="cr-replay-status" data-status="'+esc(x.status)+'">'+esc(replayStatusLabel(x.status))+'</span></div><div class="cr-replay-meta"><span>'+esc(new Date(x.created_at).toLocaleString())+'</span><span>'+esc(formatDuration(job?.duration_seconds??x.duration_seconds))+'</span><span>Peak '+esc(x.peak_viewers??0)+' viewers</span><span>'+esc(published)+'</span><span>Recording: '+esc(recording)+'</span></div>'+(progress?'<p class="cr-studio-muted">'+esc(progress)+'</p>':'')+'<div class="cr-replay-actions">'+(url?'<a class="btn secondary" href="'+esc(url)+'" target="_blank" rel="noopener">Open replay</a>':'<span class="cr-studio-muted">No playable replay URL yet</span>')+retry+recover+((x.egress_id||job?.egress_id)?'<span class="cr-studio-muted">Recording job ID: '+esc(x.egress_id||job.egress_id)+'</span>':'')+(job?.error?'<span class="cr-studio-muted">Recording error: '+esc(job.error)+'</span>':'')+'</div></article>';
 }).join('')||'<p class="cr-studio-muted">Your completed broadcasts will appear here when you go live.</p>';
}
function wireProduction(){const avail=$('[data-crew-availability-form]');if(avail)avail.addEventListener('submit',e=>saveCrewAvailability(e).catch(x=>set('[data-production-status]',x.message)));const callForm=$('[data-call-sheet-form]');if(callForm)callForm.addEventListener('submit',e=>saveCallSheet(e).catch(x=>set('[data-production-status]',x.message)));const callItemForm=$('[data-call-item-form]');if(callItemForm)callItemForm.addEventListener('submit',e=>addCallItem(e).catch(x=>set('[data-production-status]',x.message)));const accept=$('[data-crew-accept]');if(accept)accept.addEventListener('click',()=>respondToCrewInvite('accept').catch(x=>set('[data-crew-response-copy]',x.message)));const decline=$('[data-crew-decline]');if(decline)decline.addEventListener('click',()=>respondToCrewInvite('decline').catch(x=>set('[data-crew-response-copy]',x.message)));const crew=$('[data-crew-form]');if(crew)crew.addEventListener('submit',e=>addProductionCrew(e).catch(x=>set('[data-production-status]',x.message)));const crewMsg=$('[data-crew-message-form]');if(crewMsg)crewMsg.addEventListener('submit',e=>sendProductionMessage(e).catch(x=>set('[data-production-status]',x.message)));const a=$('[data-rundown-form]');if(a)a.addEventListener('submit',e=>addRundownSegment(e).catch(x=>set('[data-production-status]',x.message)));const scene=$('[data-scene-form]');if(scene)scene.addEventListener('submit',e=>switchAudienceScene(e).catch(x=>set('[data-production-status]',x.message)));const b=$('[data-lower-third-form]');if(b)b.addEventListener('submit',e=>addLowerThird(e).catch(x=>set('[data-production-status]',x.message)));const c=$('[data-producer-note-form]');if(c)c.addEventListener('submit',e=>saveProducerNote(e).catch(x=>set('[data-production-status]',x.message)));const d=$('[data-segment-timer-start]');if(d)d.addEventListener('click',startSegmentTimer);const stop=$('[data-segment-timer-stop]');if(stop)stop.addEventListener('click',()=>{clearInterval(segmentTimer);set('[data-production-status]','Segment timer paused.')});document.addEventListener('click',async e=>{const act=e.target.closest('[data-rundown-activate]');if(act&&broadcast){try{const {error:off}=await db().from('podcast_live_show_cards').update({is_active:false}).eq('broadcast_id',broadcast.id).eq('card_type','segment');if(off)throw off;const {error:on}=await db().from('podcast_live_show_cards').update({is_active:true}).eq('id',act.dataset.rundownActivate);if(on)throw on;await refreshProduction()}catch(x){set('[data-production-status]',x.message)}}const crewDel=e.target.closest('[data-crew-remove]');if(crewDel&&broadcast&&broadcast.user_id===user.id){const {error}=await db().from('podcast_live_production_crew').delete().eq('id',crewDel.dataset.crewRemove).eq('broadcast_id',broadcast.id);if(error)set('[data-production-status]',error.message);else await loadProductionDesk()}const cancel=e.target.closest('[data-crew-cancel]');if(cancel){try{await cancelCrewInvite(cancel.dataset.crewCancel)}catch(x){set('[data-production-status]',x.message)}}const callDone=e.target.closest('[data-call-complete]');if(callDone){try{await toggleCallCompletion(callDone.dataset.callComplete,callDone.checked)}catch(x){callDone.checked=!callDone.checked;set('[data-production-status]',x.message)}}const callDel=e.target.closest('[data-call-delete]');if(callDel&&broadcast&&broadcast.user_id===user.id){const {error}=await db().from('podcast_live_call_sheet_items').delete().eq('id',callDel.dataset.callDelete);if(error)set('[data-production-status]',error.message);else await loadCallSheet()}const del=e.target.closest('[data-note-delete]');if(del){const {error}=await db().from('podcast_live_producer_notes').delete().eq('id',del.dataset.noteDelete);if(error)set('[data-production-status]',error.message);else await loadProducerNotes()}})}

const replayRefreshButton=$('[data-replay-refresh]');if(replayRefreshButton)replayRefreshButton.addEventListener('click',()=>loadReplayCenter().catch(e=>say(e.message)));
let replayMonitorTimer=null;
function startReplayMonitor(){if(replayMonitorTimer)clearInterval(replayMonitorTimer);replayMonitorTimer=setInterval(()=>{if(document.visibilityState==='visible'&&user)loadReplayCenter().catch(()=>{})},15000)}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&user)loadReplayCenter().catch(()=>{})});
document.addEventListener('click',async e=>{const recover=e.target.closest('[data-replay-recover]');if(recover){recover.disabled=true;try{const result=await invoke('podcast-live-replay-recovery',{broadcast_id:recover.dataset.replayRecover});say('Replay recovered and linked to episode '+result.episode_id+'.');await loadReplayCenter()}catch(err){say('Replay recovery failed: '+err.message);recover.disabled=false}return}const retry=e.target.closest('[data-egress-retry]');if(!retry)return;retry.disabled=true;try{const result=await invoke('podcast-live-egress',{action:'start',broadcast_id:retry.dataset.egressRetry});say('Recording retry submitted.');egressJob=result.job||null;await loadReplayCenter()}catch(err){say('Recording retry failed: '+err.message);retry.disabled=false}});\nconst healthRefreshButton=$('[data-health-refresh]');if(healthRefreshButton)healthRefreshButton.addEventListener('click',()=>runPreflight().catch(e=>say(e.message)));\ndocument.addEventListener('DOMContentLoaded',async()=>{wireProduction();startHealthMonitor();try{await load();await runPreflight();await loadReplayCenter();startReplayMonitor()}catch(e){say(e.message)}});
$('[data-studio-test]').addEventListener('click',async()=>{try{await testDevices()}catch(e){say(e.message)}});
$('[data-studio-stoptest]').addEventListener('click',stopTest);
$('[data-studio-form]').addEventListener('submit',async e=>{e.preventDefault();try{await saveDetails()}catch(x){say(x.message)}});
$('[data-studio-start]').addEventListener('click',async()=>{const b=$('[data-studio-start]');b.disabled=true;try{await start()}catch(e){say(e.message);set('[data-transport-state]',e.message.includes('LIVEKIT_NOT_CONFIGURED')?'Not configured':'Connection failed');b.disabled=false}});
$('[data-studio-end]').addEventListener('click',end);
$('[data-studio-invite]').addEventListener('click',async()=>{try{await createInvite()}catch(e){set('[data-studio-invite-status]',e.message)}});
$('[data-studio-mic]').addEventListener('click',async()=>{try{await toggleMic()}catch(e){say(e.message)}});
$('[data-studio-camera]').addEventListener('click',async()=>{try{await toggleCamera()}catch(e){say(e.message)}});
window.addEventListener('online',refreshHealth);window.addEventListener('offline',refreshHealth);window.addEventListener('beforeunload',()=>{clearInterval(healthTimer);clearInterval(tick);if(room)room.disconnect();if(testStream)testStream.getTracks().forEach(t=>t.stop())});
})();