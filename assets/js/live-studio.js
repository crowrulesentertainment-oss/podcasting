import { Room, RoomEvent } from "https://cdn.jsdelivr.net/npm/livekit-client@2.15.6/dist/livekit-client.esm.mjs";
(()=>{'use strict';
const db=()=>window.CRDB,$=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user=null,broadcast=null,room=null,testStream=null,elapsed=0,tick=null,micOn=true,cameraOn=true;
const set=(s,t)=>{const e=$(s);if(e)e.textContent=t};
const say=t=>set('[data-studio-message]',t);
const clock=()=>{elapsed++;set('[data-studio-clock]',new Date(elapsed*1000).toISOString().slice(11,19))};
async function invoke(name,body){const {data,error}=await db().functions.invoke(name,{body});if(error)throw error; if(data?.error)throw Error(data.error);return data}
async function load(){if(!db())throw Error('CrowRules database client is unavailable.');const {data,error}=await db().auth.getUser();if(error)throw error;user=data.user;if(!user){say('Please sign in to use Live Studio.');return}
set('[data-db-state]','Connected');
const q=await db().from('podcasts').select('id,title').eq('creator_id',user.id).order('title');if(!q.error&&q.data?.length){$('[data-studio-shows]').innerHTML='<option value="">General creator broadcast</option>'+q.data.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>').join('')}
say('Signed in as '+(user.email||'creator')+'. Add your broadcast details, test devices, then start your show.');
}
async function testDevices(){if(!navigator.mediaDevices?.getUserMedia)throw Error('This browser does not support camera and microphone access. Use HTTPS and a current browser.');testStream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});const v=$('[data-studio-video]');v.srcObject=testStream;v.muted=true;await v.play().catch(()=>{});$('[data-studio-previewhint]').hidden=true;set('[data-camera-state]','Ready');set('[data-mic-state]','Ready');$('[data-studio-stoptest]').disabled=false;say('Camera and microphone test is running locally. You are not broadcasting.')}
function stopTest(){if(testStream){testStream.getTracks().forEach(t=>t.stop());testStream=null}const v=$('[data-studio-video]');if(!room)v.srcObject=null;$('[data-studio-stoptest]').disabled=true;if(!room){$('[data-studio-previewhint]').hidden=false;set('[data-camera-state]','Not checked');set('[data-mic-state]','Not checked')}}
async function saveDetails(){const f=$('[data-studio-form]'),d=new FormData(f),title=String(d.get('title')||'').trim();if(!title)throw Error('Enter a broadcast title.');if(broadcast){const {error}=await db().from('podcast_live_broadcasts').update({title,description:String(d.get('description')||'').trim()||null,podcast_id:String(d.get('podcast_id')||'')||null}).eq('id',broadcast.id).eq('user_id',user.id);if(error)throw error;return}const data=await invoke('podcast-live-broadcast',{action:'create',title,description:String(d.get('description')||'').trim(),podcast_id:String(d.get('podcast_id')||'')||null});broadcast=data.broadcast;set('[data-broadcast-state]','Saved');say('Broadcast details saved. Your broadcast is ready to start.')}
async function start(){if(!user)throw Error('Sign in first.');if(!broadcast)await saveDetails();if(testStream)stopTest();say('Preparing broadcast…');const prep=await invoke('podcast-live-broadcast',{action:'start',broadcast_id:broadcast.id});broadcast=prep.broadcast;set('[data-broadcast-state]','Preparing');
const token=await invoke('podcast-live-transport',{action:'token',broadcast_id:broadcast.id});
room=new Room({adaptiveStream:true,dynacast:true});
room.on(RoomEvent.TrackSubscribed,(track)=>{if(track.kind==='video'){const v=$('[data-studio-video]');v.srcObject=null;track.attach(v);$('[data-studio-previewhint]').hidden=true}});
room.on(RoomEvent.TrackUnsubscribed,(track)=>track.detach());
room.on(RoomEvent.Disconnected,()=>{set('[data-transport-state]','Disconnected')});
await room.connect(token.server_url,token.token);
await room.localParticipant.setMicrophoneEnabled(true);
await room.localParticipant.setCameraEnabled(true);
for(const pub of room.localParticipant.videoTrackPublications.values()){if(pub.track){const v=$('[data-studio-video]');pub.track.attach(v);$('[data-studio-previewhint]').hidden=true}}
const live=await invoke('podcast-live-broadcast',{action:'live',broadcast_id:broadcast.id});broadcast=live.broadcast;
set('[data-transport-state]','Connected');set('[data-broadcast-state]','LIVE');set('[data-studio-status]','ON AIR');$('[data-studio-status]').classList.add('live');
$('[data-studio-start]').disabled=true;$('[data-studio-end]').disabled=false;$('[data-studio-mic]').disabled=false;$('[data-studio-camera]').disabled=false;
elapsed=0;tick=setInterval(clock,1000);say('You are live. Your browser is connected to the CrowRules LiveKit room.')}
async function end(){if(!broadcast)return;clearInterval(tick);if(room){room.disconnect();room=null}try{const data=await invoke('podcast-live-broadcast',{action:'end',broadcast_id:broadcast.id});broadcast=data.broadcast;set('[data-broadcast-state]',broadcast.status==='replay_ready'?'Replay ready':'Processing');say('Broadcast ended. Replay processing status: '+(broadcast.status||'processing')+'.')}catch(e){say('Broadcast ended locally, but the server could not finalize it: '+e.message)}finally{set('[data-transport-state]','Disconnected');set('[data-studio-status]','STUDIO READY');$('[data-studio-status]').classList.remove('live');$('[data-studio-start]').disabled=false;$('[data-studio-end]').disabled=true;$('[data-studio-mic]').disabled=true;$('[data-studio-camera]').disabled=true;const v=$('[data-studio-video]');v.srcObject=null;$('[data-studio-previewhint]').hidden=false}}
async function toggleMic(){if(!room)return;micOn=!micOn;await room.localParticipant.setMicrophoneEnabled(micOn);$('[data-studio-mic]').textContent=micOn?'Mute microphone':'Unmute microphone'}
async function toggleCamera(){if(!room)return;cameraOn=!cameraOn;await room.localParticipant.setCameraEnabled(cameraOn);$('[data-studio-camera]').textContent=cameraOn?'Turn camera off':'Turn camera on';if(!cameraOn){$('[data-studio-video]').srcObject=null;$('[data-studio-previewhint]').hidden=false}}
document.addEventListener('DOMContentLoaded',async()=>{try{await load()}catch(e){say(e.message)}});
$('[data-studio-test]').addEventListener('click',async()=>{try{await testDevices()}catch(e){say(e.message)}});
$('[data-studio-stoptest]').addEventListener('click',stopTest);
$('[data-studio-form]').addEventListener('submit',async e=>{e.preventDefault();try{await saveDetails()}catch(x){say(x.message)}});
$('[data-studio-start]').addEventListener('click',async()=>{const b=$('[data-studio-start]');b.disabled=true;try{await start()}catch(e){say(e.message);set('[data-transport-state]',e.message.includes('LIVEKIT_NOT_CONFIGURED')?'Not configured':'Connection failed');b.disabled=false}});
$('[data-studio-end]').addEventListener('click',end);
$('[data-studio-mic]').addEventListener('click',async()=>{try{await toggleMic()}catch(e){say(e.message)}});
$('[data-studio-camera]').addEventListener('click',async()=>{try{await toggleCamera()}catch(e){say(e.message)}});
window.addEventListener('beforeunload',()=>{clearInterval(tick);if(room)room.disconnect();if(testStream)testStream.getTracks().forEach(t=>t.stop())});
})();