(()=>{'use strict';
const $=s=>document.querySelector(s), DB=()=>window.CRDB, BUCKET='neverending-audio';
let networkFollowIds=new Set(),networkPublicIds=new Set();
let user=null,projects=[],activeId='',currentTurn=null,stream=null,recorder=null,chunks=[],blob=null,blobUrl='',started=0,elapsed=0,tick=null,notificationChannel=null,liveRoomChannel=null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const active=()=>projects.find(p=>p.id===activeId);
function msg(id,t){const e=$(id);if(e)e.textContent=t}
function clock(n){const s=Math.floor(n/1000);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function setStatus(t,live=false){msg('#ne-rec-status',t);$('.ne-rec-state')?.classList.toggle('is-live',live)}
function updateClock(){const el=$('#ne-clock');if(el)el.textContent=clock(elapsed+(recorder&&recorder.state==='recording'?Date.now()-started:0))}
function cleanup(){if(tick){clearInterval(tick);tick=null}if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}
function resetButtons(){if($('#ne-start'))$('#ne-start').disabled=!currentTurn;['#ne-pause','#ne-resume','#ne-stop'].forEach(s=>{if($(s))$(s).disabled=true})}
function fail(label,error){console.error(label,error);return error?.message||String(error||'Unknown error')}
async function signedAudio(path){
 const {data,error}=await DB().storage.from(BUCKET).createSignedUrl(path,900);
 if(error||!data?.signedUrl)throw error||Error('Could not access private audio '+path);
 const response=await fetch(data.signedUrl);if(!response.ok)throw Error('Could not download audio for assembly ('+response.status+')');
 return response.arrayBuffer();
}
function wavBlob(buffer){
 const channels=Math.min(2,buffer.numberOfChannels),rate=buffer.sampleRate,frames=buffer.length,bytes=44+frames*channels*2,out=new ArrayBuffer(bytes),view=new DataView(out);
 const write=(offset,str)=>{for(let i=0;i<str.length;i++)view.setUint8(offset+i,str.charCodeAt(i))};
 write(0,'RIFF');view.setUint32(4,bytes-8,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,rate,true);view.setUint32(28,rate*channels*2,true);view.setUint16(32,channels*2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,frames*channels*2,true);
 let pos=44;for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){let sample=Math.max(-1,Math.min(1,buffer.getChannelData(ch)[i]));view.setInt16(pos,sample<0?sample*32768:sample*32767,true);pos+=2}
 return new Blob([out],{type:'audio/wav'});
}
async function assembleNext(){
 const p=active();if(!p)throw Error('Choose a Crowtinuous project first.');
 const status=$('#ne-project-status');if(status)status.textContent='Claiming the next approved contribution…';
 const claim=await DB().rpc('neverending_claim_assembly_job',{p_project_id:p.id});if(claim.error)throw claim.error;
 const payload=claim.data,job=payload.job,segment=payload.segment,previous=payload.previous_version;
 let context=null;
 try{
  status.textContent='Downloading source audio and building master version '+job.target_version+'…';
  context=new (window.AudioContext||window.webkitAudioContext)();
  const buffers=[];
  if(previous?.master_audio_path)buffers.push(await context.decodeAudioData(await signedAudio(previous.master_audio_path)));
  buffers.push(await context.decodeAudioData(await signedAudio(segment.audio_path)));
  const sampleRate=context.sampleRate,channels=Math.max(1,Math.min(2,...buffers.map(b=>b.numberOfChannels))),totalFrames=buffers.reduce((n,b)=>n+Math.ceil(b.duration*sampleRate),0);
  if(totalFrames>sampleRate*60*120)throw Error('This master exceeds the two-hour browser assembly limit. Use the server-side assembly worker for longer stories.');
  const merged=context.createBuffer(channels,totalFrames,sampleRate);let offset=0;
  for(const b of buffers){const frames=Math.ceil(b.duration*sampleRate);for(let ch=0;ch<channels;ch++){const source=b.getChannelData(Math.min(ch,b.numberOfChannels-1));merged.getChannelData(ch).set(source.subarray(0,frames),offset)}offset+=frames}
  const blob=wavBlob(merged);if(blob.size>450*1024*1024)throw Error('The assembled WAV is too large for this browser upload. Use the server-side assembly worker.');
  const path=p.id+'/'+user.id+'/masters/version-'+job.target_version+'.wav';
  const upload=await DB().storage.from(BUCKET).upload(path,blob,{contentType:'audio/wav',upsert:true});if(upload.error)throw upload.error;
  if(p.visibility==='public'){const publicCopy=await DB().storage.from('neverending-public-masters').upload(path,blob,{contentType:'audio/wav',upsert:true});if(publicCopy.error)throw publicCopy.error;}
  const included=[...(previous?.included_segment_ids||[]),segment.id];
  const published=await DB().rpc('neverending_publish_assembly',{p_job_id:job.id,p_master_audio_path:path,p_duration_seconds:Math.round(merged.duration),p_included_segment_ids:included});
  if(published.error)throw published.error;
  await refresh();status.textContent='Master version '+job.target_version+' published. The same official episode has been updated.';
 }catch(error){
  await DB().rpc('neverending_fail_assembly_job',{p_job_id:job.id,p_error:error.message||String(error)});
  await refresh();throw error;
 }finally{if(context)await context.close().catch(()=>{})}
}

async function refresh(){
 const {data,error}=await DB().from('neverending_projects').select('*').order('created_at',{ascending:false});
 if(error)throw error;projects=data||[];
 if(activeId&&!projects.some(p=>p.id===activeId))activeId='';
 if(!activeId&&projects.length)activeId=projects[0].id;
 renderProjects();await loadLedger();
}
function renderProjects(){
 const publishSelect=$('#ne-publish-project');
 if(publishSelect){const prior=publishSelect.value;publishSelect.innerHTML='<option value="">Choose your project</option>'+projects.filter(p=>p.owner_id===user?.id).map(p=>'<option value="'+p.id+'">'+esc(p.title)+'</option>').join('');publishSelect.value=projects.some(p=>p.id===prior&&p.owner_id===user?.id)?prior:(active()?.owner_id===user?.id?activeId:'');renderPublishing()}

 const list=$('#ne-project-list'),select=$('#ne-project-select');if(!list||!select)return;
 list.innerHTML=projects.length?projects.map(p=>'<div class="ne-project-item"><div><b>'+esc(p.title)+'</b><small>'+esc(p.genre)+' · '+(p.segment_count||0)+' published segment(s) · '+esc(p.status)+'</small></div><button type="button" data-ne-open="'+p.id+'">Open project</button></div>').join(''):'<p class="ne-muted">No projects yet. Start the first Crowtinuous story.</p>';
 select.innerHTML='<option value="">Choose a project</option>'+projects.map(p=>'<option value="'+p.id+'">'+esc(p.title)+'</option>').join('');
 select.value=activeId||'';
}
function renderPublishing(){
 const p=projects.find(x=>x.id===$('#ne-publish-project')?.value&&x.owner_id===user?.id);
 const desc=$('#ne-public-description'),btn=$('#ne-publish-toggle'),preview=$('#ne-cover-preview'),state=$('#ne-publish-state');
 if(!p){if(desc)desc.value='';if(btn){btn.disabled=true;btn.textContent='Publish story'}if(preview)preview.textContent='No cover artwork selected';if(state)state.textContent='Choose a project you own to manage its public listing.';return}
 if(desc)desc.value=p.public_description||p.premise||'';
 if(btn){btn.disabled=false;btn.textContent=p.visibility==='public'?'Unpublish story':'Publish now'}
 const schedule=$('#ne-schedule-release'),release=$('#ne-release-at');
 if(schedule)schedule.disabled=false;
 if(release){if(p.scheduled_release_at){const d=new Date(p.scheduled_release_at);const pad=n=>String(n).padStart(2,'0');release.value=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())}else release.value=''}
 if(state&&p.scheduled_release_at&&new Date(p.scheduled_release_at)>new Date())state.textContent='SCHEDULED · '+new Date(p.scheduled_release_at).toLocaleString()+' · This story will appear in the upcoming premieres list until release.';
 if(preview)preview.innerHTML=p.cover_image_path?'<img src="'+esc(DB().storage.from('neverending-artwork').getPublicUrl(p.cover_image_path).data.publicUrl)+'" alt="Story cover artwork">':'No cover artwork selected';
 if(state)state.textContent=(p.visibility==='public'?'PUBLIC · Published '+(p.published_at?new Date(p.published_at).toLocaleDateString():''):'PRIVATE · Not listed')+' · '+(p.current_master_path?'Master version '+p.current_master_version+' is assembled.':'An assembled master is required before publishing.');
}
async function savePresentation(){
 const p=projects.find(x=>x.id===$('#ne-publish-project')?.value&&x.owner_id===user?.id);if(!p)return;
 const status=$('#ne-publish-status'),button=$('#ne-save-presentation');button.disabled=true;
 try{
  let cover=p.cover_image_path||null;const file=$('#ne-cover-file')?.files?.[0];
  if(file){if(file.size>5*1024*1024)throw Error('Artwork must be 5 MB or smaller.');const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[file.type];if(!ext)throw Error('Use a JPG, PNG or WebP image.');cover=p.id+'/cover.'+ext;const up=await DB().storage.from('neverending-artwork').upload(cover,file,{upsert:true,contentType:file.type});if(up.error)throw up.error}
  const {error}=await DB().from('neverending_projects').update({public_description:$('#ne-public-description').value.trim(),cover_image_path:cover}).eq('id',p.id).eq('owner_id',user.id);
  if(error)throw error;status.textContent='Story presentation saved.';await refresh();
 }catch(e){status.textContent='Could not save: '+(e.message||String(e))}
 finally{button.disabled=false}
}
async function togglePublication(){
 const p=projects.find(x=>x.id===$('#ne-publish-project')?.value&&x.owner_id===user?.id);if(!p)return;
 const status=$('#ne-publish-status'),button=$('#ne-publish-toggle');button.disabled=true;
 try{
  const visibility=p.visibility==='public'?'private':'public';
  if(visibility==='public'){
   if(!p.current_master_path)throw Error('Assemble and publish at least one approved contribution before listing this story.');
   const signed=await DB().storage.from(BUCKET).createSignedUrl(p.current_master_path,900);
   if(signed.error||!signed.data?.signedUrl)throw signed.error||Error('Could not access the private master audio.');
   const response=await fetch(signed.data.signedUrl);if(!response.ok)throw Error('Could not retrieve the current master audio.');
   const audio=await response.blob();
   const copy=await DB().storage.from('neverending-public-masters').upload(p.current_master_path,audio,{upsert:true,contentType:'audio/wav'});
   if(copy.error)throw copy.error;
  }
  const {error}=await DB().from('neverending_projects').update({visibility}).eq('id',p.id).eq('owner_id',user.id);
  if(error)throw error;
  status.textContent=visibility==='public'?'Your story is now listed for listeners.':'Your story is now private and removed from the public library.';
  await refresh();$('#ne-publish-project').value=p.id;renderPublishing();
 }catch(e){status.textContent='Publication was not changed: '+(e.message||String(e))}
 finally{button.disabled=false}
}
async function scheduleRelease(){
 const p=projects.find(x=>x.id===$('#ne-publish-project')?.value&&x.owner_id===user?.id);if(!p)return;
 const status=$('#ne-publish-status'),button=$('#ne-schedule-release');button.disabled=true;
 try{
  const raw=$('#ne-release-at')?.value;if(!raw)throw Error('Choose a premiere date and time.');
  const releaseAt=new Date(raw);if(Number.isNaN(releaseAt.getTime())||releaseAt.getTime()<=Date.now()+60000)throw Error('Choose a premiere at least one minute in the future.');
  if(!p.current_master_path)throw Error('Assemble an approved contribution before scheduling a premiere.');
  const signed=await DB().storage.from(BUCKET).createSignedUrl(p.current_master_path,900);
  if(signed.error||!signed.data?.signedUrl)throw signed.error||Error('Could not access the current master audio.');
  const response=await fetch(signed.data.signedUrl);if(!response.ok)throw Error('Could not retrieve the current master audio.');
  const copy=await DB().storage.from('neverending-public-masters').upload(p.current_master_path,await response.blob(),{upsert:true,contentType:'audio/wav'});
  if(copy.error)throw copy.error;
  const {error}=await DB().from('neverending_projects').update({visibility:'public',scheduled_release_at:releaseAt.toISOString()}).eq('id',p.id).eq('owner_id',user.id);
  if(error)throw error;
  status.textContent='Premiere scheduled for '+releaseAt.toLocaleString()+'. Your story is now listed in upcoming premieres.';
  await refresh();$('#ne-publish-project').value=p.id;renderPublishing();
 }catch(e){status.textContent='Could not schedule premiere: '+(e.message||String(e))}
 finally{button.disabled=false}
}
async function loadLedger(){
 const host=$('#ne-ledger'),p=active();if(!host)return;
 if(!p){host.innerHTML='<p class="ne-muted">Select a project to view its contribution ledger.</p>';currentTurn=null;msg('#ne-turn-status','Select a project to see its next available turn.');if($('#ne-claim'))$('#ne-claim').disabled=true;resetButtons();return}
 const [{data:segments,error:se},{data:turns,error:te},{data:members,error:me},{data:jobs,error:je},{data:notes,error:ne},{data:documents,error:de},{data:docVersions,error:dve},{data:collab,error:ce},{data:sessionNotes,error:sne},{data:scenes,error:sceneError},{data:sceneRecordings,error:recordingError},{data:finalCuts,error:finalCutError},{data:activity,error:ae}]=await Promise.all([
 DB().from('neverending_segments').select('*').eq('project_id',p.id).order('segment_number'),
 DB().from('neverending_turns').select('*').eq('project_id',p.id).order('turn_number'),
 DB().from('neverending_members').select('user_id,role').eq('project_id',p.id).eq('invitation_status','accepted'),
 DB().from('neverending_assembly_jobs').select('id,segment_id,target_version,status,attempt_count,last_error,created_at').eq('project_id',p.id).order('created_at',{ascending:false}),
 DB().from('neverending_story_notes').select('id,author_id,note_type,title,body,is_private,created_at').eq('project_id',p.id).eq('is_private',false).order('created_at',{ascending:false}).limit(80),
 DB().from('neverending_story_documents').select('id,doc_type,title,content,created_by,updated_at').eq('project_id',p.id).order('updated_at',{ascending:false}),
 DB().from('neverending_story_document_versions').select('id,document_id,doc_type,title,content,changed_by,created_at').eq('project_id',p.id).order('created_at',{ascending:false}).limit(150),
 DB().from('crowtinuos_collaboration').select('id,document_id,entry_type,body,proposed_title,proposed_content,status,author_id,created_at,reviewed_by,reviewed_at').eq('project_id',p.id).order('created_at',{ascending:false}).limit(100),
 DB().from('crowtinuos_session_notes').select('id,project_id,content,updated_by,updated_at').eq('project_id',p.id).maybeSingle(),
 DB().from('crowtinuos_scenes').select('id,sequence_no,title,synopsis,status,assigned_to,story_document_id,script_text,director_notes,updated_at').eq('project_id',p.id).order('sequence_no'),
 DB().from('crowtinuos_scene_recordings').select('id,scene_id,take_number,audio_path,mime_type,duration_seconds,submitted_by,status,director_note,reviewed_at,created_at').eq('project_id',p.id).order('created_at',{ascending:false}),
 DB().from('crowtinuos_final_cuts').select('id,version,title,source_take_ids,source_snapshot,transition_ms,sound_effect_path,sound_effect_volume,master_audio_path,duration_seconds,created_at').eq('project_id',p.id).order('version',{ascending:false}),
 DB().from('neverending_activity').select('id,actor_id,event_type,summary,created_at').eq('project_id',p.id).order('created_at',{ascending:false}).limit(50)
 ]);
 if(se||te||me||je||ne||de||dve||ce||sne||sceneError||recordingError||finalCutError||ae){host.innerHTML='<p class="ne-muted">Could not load project activity: '+esc(fail('Load ledger',se||te||me||je||ne||ae))+'</p>';return}
 const episodeQuery=p.podcast_episode_id?await DB().from('podcast_episodes').select('id,podcast_id,title,status,slug,description,season_number,episode_number,scheduled_at,published_at,duration_seconds,audio_url,artwork_url,show_notes,is_explicit,play_count,total_plays').eq('id',p.podcast_episode_id).maybeSingle():{data:null,error:null};
 if(episodeQuery.error){host.innerHTML='<p class="ne-muted">Could not load the official episode: '+esc(episodeQuery.error.message)+'</p>';return}
 const officialEpisode=episodeQuery.data;
 const myTurn=(turns||[]).find(t=>t.assigned_user_id===user?.id&&['claimed','recording','changes_requested'].includes(t.status));
 const next=(turns||[]).find(t=>t.status==='available');
 currentTurn=myTurn||null;
 if(!currentTurn&&next){msg('#ne-turn-status','Turn '+next.turn_number+' is available. Claim it to become the next voice.');$('#ne-claim').disabled=false}
 else if(currentTurn){msg('#ne-turn-status','You own turn '+currentTurn.turn_number+' · '+currentTurn.status+'. Record and submit your contribution.');$('#ne-claim').disabled=true}
 else{msg('#ne-turn-status','No open turn right now. The project owner can create the next turn after review.');$('#ne-claim').disabled=true}
 resetButtons();
 const memberLine=(members||[]).map(m=>'<span class="cr-pill">'+esc(m.role)+'</span>').join(' ');
 let html='<div class="ne-segment"><span class="ne-segment-number">∞</span><div><b>'+esc(p.title)+'</b><p>'+esc(p.premise)+'</p><p>'+esc(memberLine||'')+'</p></div><span class="cr-pill">'+esc(p.visibility)+'</span></div>';
 if(officialEpisode){html+='<div class="ne-master-player"><div><b>ONE OFFICIAL EPISODE · '+esc(officialEpisode.title)+'</b><p>Episode 1 · '+esc(officialEpisode.status)+' · This same episode is retained as the story grows.</p></div></div>'}
 if(p.current_master_path){html+='<div class="ne-master-player"><div><b>Current continuous master · v'+esc(p.current_master_version)+'</b><p>'+Math.round(p.total_duration_seconds||0)+' seconds · '+(p.segment_count||0)+' approved contribution(s)</p></div><audio controls preload="none" id="ne-master-audio"></audio></div>';}else{html+='<div class="ne-master-player"><b>Master episode is waiting for its first approved contribution.</b><p>Approved segments enter the ordered assembly queue.</p></div>'}
 for(const s of (segments||[])){
  let review='';
  if(['submitted','in_review','changes_requested'].includes(s.status)){
   review='<div class="ne-review-actions"><button type="button" data-ne-review="approved" data-id="'+s.id+'">Approve</button><button type="button" data-ne-review="changes_requested" data-id="'+s.id+'">Request changes</button><button type="button" data-ne-review="rejected" data-id="'+s.id+'">Reject</button></div>';
  }
  html+='<div class="ne-segment"><span class="ne-segment-number">'+String(s.segment_number).padStart(2,'0')+'</span><div><b>'+esc(s.title)+'</b><p>'+esc(s.status)+' · '+Math.round(s.duration_seconds||0)+' sec · '+esc(s.handoff_note||'No handoff note')+'</p><audio controls preload="none" data-ne-audio="'+s.id+'"></audio>'+review+'</div><span class="cr-pill">'+esc(s.status)+'</span></div>';
 }
 const teamIds=[...new Set([p.owner_id,...(members||[]).map(m=>m.user_id),...(segments||[]).map(s=>s.creator_id),...(sceneRecordings||[]).map(r=>r.submitted_by),...(activity||[]).map(a=>a.actor_id)].filter(Boolean))];
 const teamProfiles=teamIds.length?await DB().from('podcasting_profiles').select('id,display_name,username,avatar_url').in('id',teamIds):{data:[],error:null};
 const teamNames=new Map((teamProfiles.data||[]).map(x=>[x.id,x.display_name||x.username||'Podcasting creator']));
 const contributorCounts={};for(const seg of (segments||[]))if(seg.status==='published'&&seg.creator_id)contributorCounts[seg.creator_id]=(contributorCounts[seg.creator_id]||0)+1;
 const milestoneData=[
  ['Story launched','Project premise and official episode created',true],
  ['Creator team formed','At least one collaborator has joined',(members||[]).some(m=>m.role!=='owner')],
  ['First voice recorded','A contribution has been submitted',(segments||[]).length>0],
  ['First contribution published','An approved contribution is in the public master',(segments||[]).some(s=>s.status==='published')],
  ['Continuous episode released','A published master version is available',!!p.current_master_path]
 ];
 const doneMilestones=milestoneData.filter(m=>m[2]).length;
 const ownerControls=p.owner_id===user?.id;
 const teamCards=teamIds.map(id=>{
  const member=(members||[]).find(m=>m.user_id===id),role=id===p.owner_id?'owner':member?.role||'guest contributor';
  const credits=contributorCounts[id]||0;
  let controls='';
  if(ownerControls&&member&&id!==p.owner_id)controls='<div class="ne-team-controls"><label>Role<select data-ne-team-role data-user="'+id+'">'+['editor','story_director','contributor','listener'].map(r=>'<option value="'+r+'" '+(role===r?'selected':'')+'>'+r.replace('_',' ')+'</option>').join('')+'</select></label><button type="button" data-ne-team-remove data-user="'+id+'">Remove</button></div>';
  return '<article class="ne-team-person"><div><b>'+esc(id===p.owner_id?(teamNames.get(id)||'Project owner')+' · Owner':teamNames.get(id)||'Podcasting creator')+'</b><small>'+esc(role)+' · '+credits+' published contribution(s) · '+(segments||[]).filter(x=>x.creator_id===id).length+' total recording(s)</small></div>'+controls+'</article>';
 }).join('');
 const publishedSegments=(segments||[]).filter(s=>s.status==='published'&&s.creator_id);
 const totalCreditedSeconds=publishedSegments.reduce((sum,s)=>sum+Math.max(0,Number(s.duration_seconds)||0),0);
 const creatorStats=[...new Set(publishedSegments.map(s=>s.creator_id))].map(id=>{
  const rows=publishedSegments.filter(s=>s.creator_id===id),seconds=rows.reduce((sum,s)=>sum+Math.max(0,Number(s.duration_seconds)||0),0);
  return {id,name:teamNames.get(id)||'Podcasting creator',count:rows.length,seconds,share:totalCreditedSeconds?seconds/totalCreditedSeconds*100:0};
 }).sort((a,b)=>b.seconds-a.seconds);
 const badgeClaim=await DB().rpc('neverending_claim_earned_badges');
 const badgeCatalog=await DB().from('podcast_badge_catalog').select('badge_key,name,description,icon,display_order').eq('is_active',true).order('display_order');
 const myBadges=await DB().from('podcast_creator_badges').select('badge_key,awarded_at,metadata').eq('user_id',user.id).order('awarded_at',{ascending:false});
 const periodStart=new Date();periodStart.setUTCDate(1);const awardPeriod=periodStart.toISOString().slice(0,10);
 const awardNomQuery=await DB().from('neverending_award_nominations').select('id,category,project_id,nominee_id,nominated_by,vote_count,created_at').eq('project_id',p.id).eq('period_start',awardPeriod).order('created_at',{ascending:false});
 const earnedBadges=(myBadges.data||[]),catalog=(badgeCatalog.data||[]);
 const badgeCards=earnedBadges.map(b=>{const meta=catalog.find(c=>c.badge_key===b.badge_key);return '<article class="ne-recognition-badge"><span>'+esc(meta?.icon||'✦')+'</span><div><b>'+esc(meta?.name||b.badge_key.replaceAll('_',' '))+'</b><small>'+esc(meta?.description||'Crowtinuous creator recognition')+'</small><small>Earned '+new Date(b.awarded_at).toLocaleDateString()+'</small></div></article>'}).join('');
 const nominationRows=(awardNomQuery.data||[]).map(n=>{const nominee=teamNames.get(n.nominee_id)||'Recognized creator';const votes=Math.max(0,Number(n.vote_count)||0);const voted=false;return '<article class="ne-award-nomination"><div><b>'+esc(nominee)+'</b><small>'+esc(n.category.replaceAll('_',' '))+' · '+votes+' vote(s)</small></div><button type="button" class="cr-btn alt" data-ne-award-vote="'+n.id+'" data-category="'+esc(n.category)+'" '+(voted||n.nominee_id===user.id?'disabled':'')+'>'+(voted?'Voted':n.nominee_id===user.id?'Your nomination':'Vote')+'</button></article>'}).join('');
 const eligibleNominees=creatorStats.map(c=>'<option value="'+c.id+'">'+esc(c.name)+'</option>').join('');
 const awardPanel='<section class="ne-collab-panel ne-recognition-panel"><div class="cr-kicker">CROWTINUOS CREATOR RECOGNITION</div><h3>Achievements & monthly honors</h3><p class="ne-small">Earn permanent creator badges through verified published contributions. Public project collaborators can nominate eligible contributors for monthly community honors.</p><div class="ne-recognition-summary"><b>'+earnedBadges.length+'</b><span>Earned Crowtinuous badges</span></div><div class="ne-recognition-badges">'+(badgeCards||'<p class="ne-muted">Your first recognition badge will appear when you publish an eligible contribution or launch a public story.</p>')+'</div><h4>This month’s community nominations</h4>'+(p.visibility==='public'&&creatorStats.length?'<form class="ne-award-nominate" data-ne-award-nominate><label>Nominate a creator<select name="nominee_id" required><option value="">Choose an eligible contributor</option>'+eligibleNominees+'</select></label><label>Award category<select name="category"><option value="voice_of_month">Voice of the Month</option><option value="story_of_month">Story of the Month</option><option value="ensemble_of_month">Ensemble of the Month</option></select></label><button class="cr-btn" type="submit">Submit nomination</button><small data-ne-award-status role="status"></small></form>':'<p class="ne-muted">Monthly nominations are available for eligible contributors to public Crowtinuous projects.</p>')+'<div class="ne-award-nominations">'+(nominationRows||'<p class="ne-muted">No nominations for this project yet this month.</p>')+'</div><small class="ne-analytics-disclaimer">Badges are permanent recognition, not payment or employment status. Monthly votes are one per person per nomination. This panel records community nominations and votes; it does not automatically declare a winner.</small></section>';
 html+=awardPanel;
 const hallResult=await DB().rpc('neverending_hall_of_fame',{p_limit:12});
 const hallRows=hallResult.data||[],hallIds=hallRows.map(x=>x.user_id).filter(Boolean);
 const hallBadgeResult=hallIds.length?await DB().from('podcast_creator_badges').select('user_id,badge_key,awarded_at,metadata').in('user_id',hallIds):{data:[]};
 const hallCards=hallRows.map(person=>{
  const badges=(hallBadgeResult.data||[]).filter(b=>b.user_id===person.user_id&&b.metadata?.is_public===true);
  const avatar=person.avatar_url?'<img src="'+esc(person.avatar_url)+'" alt="">':'<span>'+esc((person.display_name||person.username||'C').slice(0,1).toUpperCase())+'</span>';
  return '<article class="ne-hall-card"><div class="ne-hall-avatar">'+avatar+'</div><div class="ne-hall-copy"><b><a href="../profile/?id='+encodeURIComponent(person.user_id)+'">'+esc(person.display_name||person.username||'Crowtinuous creator')+'</a></b><small>'+(person.username?'@'+esc(person.username)+' · ':'')+'Rank #'+person.rank_position+'</small><div class="ne-hall-stats"><span>'+Number(person.contribution_count||0)+' contributions</span><span>'+Math.round(Number(person.total_minutes||0))+' credited minutes</span><span>'+Number(person.story_count||0)+' stories</span></div>'+(badges.length?'<div class="ne-hall-badges">'+badges.map(b=>'<span>'+esc(b.badge_key.replaceAll('_',' '))+'</span>').join('')+'</div>':'')+'</div></article>';
 }).join('');
 html+='<section class="ne-collab-panel ne-legacy-panel"><div class="cr-kicker">CROWTINUOS CREATOR LEGACY</div><h3>Hall of Fame</h3><p class="ne-small">A permanent celebration of the creators whose published voices and stories built Crowtinuous. Rankings reflect verified published contributions, credited minutes and public stories.</p><div class="ne-hall-list">'+(hallCards||'<p class="ne-muted">The Hall of Fame will appear as eligible public creator contributions are recorded.</p>')+'</div><p class="ne-analytics-disclaimer">Hall of Fame totals are lifetime platform contribution records. Only badges explicitly marked public are displayed here. Select a creator to view their public Podcasting profile.</p></section>';
 const episodePlays=Math.max(0,Number(officialEpisode?.total_plays??officialEpisode?.play_count)||0);
 const analyticsRows=creatorStats.map(c=>'<tr><td><b>'+esc(c.name)+'</b></td><td>'+c.count+'</td><td>'+Math.round(c.seconds/60)+' min</td><td>'+c.share.toFixed(1)+'%</td></tr>').join('');
 html+='<section class="ne-collab-panel ne-analytics-panel"><div class="cr-kicker">CROWTINUOS PRODUCTION ANALYTICS</div><h3>Performance & creator contribution</h3><p class="ne-small">A transparent view of released episode activity and verified published contribution time. Contribution share is calculated from published recording minutes, not from unverified claims or private takes.</p><div class="ne-analytics-metrics"><article><b>'+episodePlays.toLocaleString()+'</b><span>Recorded episode plays</span></article><article><b>'+publishedSegments.length+'</b><span>Published contributions</span></article><article><b>'+Math.round(totalCreditedSeconds/60).toLocaleString()+'</b><span>Credited minutes</span></article><article><b>'+creatorStats.length+'</b><span>Credited creators</span></article></div><h4>Creator contribution ledger</h4><div class="ne-analytics-table-wrap"><table class="ne-analytics-table"><thead><tr><th>Creator</th><th>Contributions</th><th>Credited time</th><th>Time share</th></tr></thead><tbody>'+(analyticsRows||'<tr><td colspan="4">Published creator contributions will appear here.</td></tr>')+'</tbody></table></div><p class="ne-analytics-disclaimer">Plays reflect the episode counters currently recorded by Podcasting; they are not unique-listener or completion-rate analytics. Time share is an attribution metric only. No revenue, royalty balance, or payout is calculated or promised by this dashboard.</p></section>';
 html+='<section class="ne-collab-panel"><div class="cr-kicker">COLLABORATION HQ</div><h3>Production milestones</h3><div class="ne-milestone-progress"><span>'+doneMilestones+' of '+milestoneData.length+' milestones complete</span><div><i style="width:'+Math.round(doneMilestones/milestoneData.length*100)+'%"></i></div></div><div class="ne-milestone-grid">'+milestoneData.map(m=>'<div class="ne-milestone '+(m[2]?'is-done':'')+'"><b>'+(m[2]?'✓':'○')+' '+esc(m[0])+'</b><small>'+esc(m[1])+'</small></div>').join('')+'</div><h4>Team management & contribution history</h4><p class="ne-small">'+(ownerControls?'Manage active collaborators and their access. Changes apply immediately.':'Your project role, team roster and verified contribution record.')+'</p><div class="ne-team-list">'+teamCards+'</div></section>';
 const activityRows=(activity||[]).map(a=>'<article class="ne-activity-item"><span class="ne-activity-dot"></span><div><b>'+esc(a.summary)+'</b><small>'+esc(teamNames.get(a.actor_id)||'Project activity')+' · '+new Date(a.created_at).toLocaleString()+'</small></div><span class="cr-pill">'+esc(a.event_type.replaceAll('_',' '))+'</span></article>').join('');
 html+='<section class="ne-collab-panel ne-activity-panel"><div class="cr-kicker">LIVE STORY TIMELINE</div><h3>Creator activity</h3><p class="ne-small">A shared history of recordings, review decisions, published contributions, team changes and public planning notes.</p><div class="ne-activity-feed">'+(activityRows||'<p class="ne-muted">No team activity yet. The first contribution or team update will appear here.</p>')+'</div><small class="ne-activity-foot">'+(activity||[]).length+' recent event(s) · Private recordings and private notes are excluded.</small></section>';
 html+='<section class="ne-collab-panel"><div class="cr-kicker">SHARED WRITERS’ ROOM</div><h3>Story planning & team notes</h3><p class="ne-small">Notes added here are visible to project members. Mention a teammate by typing their exact <b>@username</b> in the heading or note. Only accepted project collaborators can be notified.</p><p class="ne-mention-roster">TEAM USERNAMES · ' + (teamProfiles.data||[]).filter(x=>x.username&&([p.owner_id,...(members||[]).map(m=>m.user_id)].includes(x.id))).map(x=>'@'+esc(x.username)).join(' · ') + '</p><form class="ne-story-note-form" data-ne-note-form><label>Note type<select name="note_type"><option value="planning">Story planning</option><option value="continuity">Continuity decision</option><option value="character">Character development</option><option value="production">Production update</option></select></label><label>Heading<input name="title" maxlength="120" required placeholder="A detail the team should remember"></label><label>Team note<textarea name="body" maxlength="3000" rows="4" required placeholder="Share an idea, decision or update with the team…"></textarea></label><button class="cr-btn" type="submit">Post team note</button><p class="ne-status" data-ne-note-status role="status"></p></form><div class="ne-story-notes">'+((notes||[]).length?(notes||[]).map(n=>'<article class="ne-story-note"><div><span class="cr-pill">'+esc(n.note_type)+'</span><small>'+esc(teamNames.get(n.author_id)||'Project collaborator')+' · '+new Date(n.created_at).toLocaleString()+'</small></div><b>'+esc(n.title||'Team note')+'</b><p>'+esc(n.body)+'</p></article>').join(''):'<p class="ne-muted">Your team notes and story decisions will appear here.</p>')+'</div></section>';
 const isEditor=p.owner_id===user.id||['editor','story_director'].includes((members||[]).find(m=>m.user_id===user.id)?.role);
 const pending=(jobs||[]).some(j=>['queued','failed'].includes(j.status));
 html+='<section class="ne-story-editor"><div class="cr-kicker">COLLABORATIVE STORY BIBLE</div><h3>Story editor</h3><p class="ne-small">Build a shared reference library for characters, plot threads, timeline events and continuity rules. Project owners and editors can create, revise and remove entries; accepted collaborators can read them.</p><form class="ne-document-form" data-ne-document-form><label>Document type<select name="doc_type"><option value="character">Character profile</option><option value="plot">Plot outline / thread</option><option value="timeline">Timeline event</option><option value="continuity">Continuity rule</option></select></label><label>Title<input name="title" maxlength="140" required placeholder="Character name, plot thread, event or rule"></label><label>Details<textarea name="content" maxlength="8000" rows="5" required placeholder="Record the details the whole team should keep consistent…"></textarea></label><button class="cr-btn" type="submit">Add to story bible</button><p class="ne-status" data-ne-document-status role="status"></p></form><div class="ne-document-list">'+((documents||[]).length?(documents||[]).map(d=>'<article class="ne-document-card"><div class="ne-document-meta"><span class="cr-pill">'+esc(d.doc_type)+'</span><small>Updated '+new Date(d.updated_at).toLocaleString()+'</small></div><b>'+esc(d.title)+'</b><p>'+esc(d.content)+'</p>'+(p.owner_id===user.id||['editor','story_director'].includes((members||[]).find(m=>m.user_id===user.id)?.role)?'<div class="ne-document-actions"><button type="button" class="cr-btn alt" data-ne-document-edit="'+d.id+'">Edit</button><button type="button" class="cr-btn alt" data-ne-document-delete="'+d.id+'">Delete</button></div>':'')+'<details class="ne-version-history"><summary>Version history ('+((docVersions||[]).filter(v=>v.document_id===d.id).length)+')</summary>'+((docVersions||[]).filter(v=>v.document_id===d.id).slice(0,8).map(v=>'<div class="ne-version-row"><div><b>'+esc(v.title)+'</b><small>'+new Date(v.created_at).toLocaleString()+'</small><p>'+esc(v.content.slice(0,220))+(v.content.length>220?'…':'')+'</p></div>'+(p.owner_id===user.id||['editor','story_director'].includes((members||[]).find(m=>m.user_id===user.id)?.role)?'<button type="button" class="cr-btn alt" data-ne-version-restore="'+v.id+'">Restore</button>':'')+'</div>').join('')||'<p class="ne-muted">No previous versions yet. Editing this entry will create the first snapshot.</p>')+'</details></article>').join(''):'<p class="ne-muted">The story bible is empty. Add your first character, plot thread, timeline event or continuity rule.</p>')+'</div></section>';
 html+='<section class="ne-scene-workshop"><div class="cr-kicker">CROWTINUOS SCENE WORKSHOP</div><h3>Build the story, scene by scene</h3><p class="ne-small">Turn the Story Bible into a production-ready sequence. Assign collaborators and move each scene from its first idea through recording and approval.</p><form class="ne-document-form" data-ne-scene-form><div class="ne-scene-form-grid"><label>Scene number<input type="number" name="sequence_no" min="1" max="9999" value="'+(((scenes||[]).reduce((n,x)=>Math.max(n,x.sequence_no),0))+1)+'" required></label><label>Scene title<input name="title" maxlength="160" required placeholder="The arrival at the old station"></label></div><label>Scene synopsis<textarea name="synopsis" maxlength="5000" rows="3" placeholder="What happens, what changes, and what must the audience learn?"></textarea></label><div class="ne-scene-form-grid"><label>Story Bible reference<select name="story_document_id"><option value="">No linked entry</option>'+((documents||[]).map(d=>'<option value="'+d.id+'">'+esc(d.title)+'</option>').join(''))+'</select></label><label>Assign creator<select name="assigned_to"><option value="">Unassigned</option>'+((members||[]).map(m=>'<option value="'+m.user_id+'">'+esc(teamNames.get(m.user_id)||'Collaborator')+'</option>').join(''))+'</select></label></div><button class="cr-btn" type="submit">Add scene to sequence</button><p class="ne-status" data-ne-scene-status role="status"></p></form><div class="ne-scene-list">'+((scenes||[]).length?(scenes||[]).map(sc=>'<article class="ne-scene-card"><div class="ne-scene-heading"><span class="cr-pill">SCENE '+sc.sequence_no+'</span><span class="cr-pill">'+esc(sc.status.replaceAll('_',' '))+'</span></div><h4>'+esc(sc.title)+'</h4><p>'+esc(sc.synopsis||'No synopsis added yet.')+'</p>'+(sc.story_document_id?'<small>Story Bible: '+esc((documents||[]).find(d=>d.id===sc.story_document_id)?.title||'Reference')+'</small>':'')+'<form data-ne-scene-update="'+sc.id+'" class="ne-scene-update"><label>Assigned creator<select name="assigned_to"><option value="">Unassigned</option>'+((members||[]).map(m=>'<option value="'+m.user_id+'" '+(m.user_id===sc.assigned_to?'selected':'')+'>'+esc(teamNames.get(m.user_id)||'Collaborator')+'</option>').join(''))+'</select></label><label>Production status<select name="status">'+[['idea','Idea'],['drafting','Drafting'],['ready_to_record','Ready to record'],['recorded','Recorded'],['approved','Approved']].map(([v,l])=>'<option value="'+v+'" '+(sc.status===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><button class="cr-btn alt" type="submit">Update scene</button></form><form data-ne-scene-script="'+sc.id+'" class="ne-scene-script"><label>Recording script<textarea name="script_text" maxlength="20000" rows="5" placeholder="Dialogue, narration, cues and performance directions…">'+esc(sc.script_text||'')+'</textarea></label><label>Director notes<textarea name="director_notes" maxlength="8000" rows="3" placeholder="Tone, pacing, emotion, sound cues, retakes…">'+esc(sc.director_notes||'')+'</textarea></label><button class="cr-btn alt" type="submit">Save script & notes</button><small data-ne-script-status></small></form><form data-ne-scene-take="'+sc.id+'" class="ne-scene-take"><label>Submit audio take<input type="file" name="audio" accept="audio/*" required></label><label>Take note<input name="note" maxlength="1000" placeholder="Take 2 — softer delivery, cleaner ending"></label><button class="cr-btn" type="submit">Upload take</button><small data-ne-take-status></small></form><div class="ne-scene-takes">'+((sceneRecordings||[]).filter(t=>t.scene_id===sc.id).map(t=>'<article class="ne-scene-take-card"><div class="ne-scene-heading"><b>Take '+t.take_number+'</b><span class="cr-pill">'+esc(t.status.replaceAll('_',' '))+'</span><small>'+new Date(t.created_at).toLocaleString()+'</small></div><audio controls preload="none" data-ne-take-audio="'+t.id+'"></audio><p>'+esc(t.director_note||'No director feedback yet.')+'</p>'+(isEditor?'<div class="ne-take-review"><input type="text" maxlength="3000" placeholder="Director feedback" value="'+esc(t.director_note||'')+'" data-ne-review-note="'+t.id+'"><button type="button" class="cr-btn alt" data-ne-take-review="'+t.id+'" data-decision="approved">Approve</button><button type="button" class="cr-btn alt" data-ne-take-review="'+t.id+'" data-decision="changes_requested">Request retake</button></div>':'')+'</article>').join('')||'<p class="ne-muted">No audio takes submitted yet.</p>')+'</div></article>').join(''):'<p class="ne-muted">No scenes yet. Add the opening scene to start your production sequence.</p>')+'</div></section>';
 html+='<section class="ne-final-cut"><div class="cr-kicker">CROWTINUOS FINAL CUT STUDIO</div><h3>Assemble the finished story</h3><p class="ne-small">Choose approved performances, set their order, blend scene transitions, and optionally layer a sound effect. Every render is saved as a new private version; source takes remain untouched.</p>'+(!isEditor?'<p class="ne-muted">Final Cut rendering is available to project owners, editors and story directors.</p>':'<form class="ne-final-cut-form" data-ne-final-cut-form><label>Final cut title<input name="title" maxlength="160" value="Final Cut '+((finalCuts||[]).length+1)+'" required></label><div class="ne-final-cut-settings"><label>Crossfade between scenes<select name="transition_ms"><option value="0">Hard cut</option><option value="250">Quick · 0.25 sec</option><option value="500" selected>Standard · 0.5 sec</option><option value="1000">Smooth · 1 sec</option><option value="2000">Cinematic · 2 sec</option></select></label><label>Sound effect / ambience (optional)<input type="file" name="sound_effect" accept="audio/*"></label><label>Sound effect volume <input type="range" name="sound_effect_volume" min="0" max="1" step="0.05" value="0.25"></label></div><div class="ne-final-cut-sources">'+((sceneRecordings||[]).filter(t=>t.status==='approved').sort((a,b)=>{const sa=(scenes||[]).find(x=>x.id===a.scene_id),sb=(scenes||[]).find(x=>x.id===b.scene_id);return (sa?.sequence_no||0)-(sb?.sequence_no||0)||a.take_number-b.take_number}).map((t,i)=>{const sc=(scenes||[]).find(x=>x.id===t.scene_id);return '<label class="ne-final-cut-source"><input type="checkbox" name="take" value="'+t.id+'" data-ne-cut-select><span><b>Scene '+(sc?.sequence_no||'?')+' · '+esc(sc?.title||'Scene')+'</b><small>Take '+t.take_number+' · '+esc(teamNames.get(t.submitted_by)||'Creator')+'</small></span><input aria-label="Sequence position" type="number" min="1" max="200" value="'+(i+1)+'" data-ne-cut-order="'+t.id+'"></label>'}).join('')||'<p class="ne-muted">No approved scene recordings are ready to assemble yet. Approve a take in the Scene Workshop first.</p>')+'</div><button class="cr-btn" type="submit" '+(!(sceneRecordings||[]).some(t=>t.status==='approved')?'disabled':'')+'>Render final cut</button><p class="ne-status" data-ne-cut-status role="status"></p></form>')+'<div class="ne-final-cut-history"><h4>Rendered versions</h4>'+((finalCuts||[]).map(c=>'<article class="ne-final-cut-version"><div><b>Version '+c.version+' · '+esc(c.title)+'</b><small>'+c.duration_seconds+' sec · '+new Date(c.created_at).toLocaleString()+' · '+c.source_take_ids.length+' approved takes</small></div><audio controls preload="none" data-ne-final-cut-audio="'+c.id+'"></audio><a class="cr-btn alt" href="#" data-ne-final-cut-download="'+c.id+'">Download WAV</a></article>').join('')||'<p class="ne-muted">No final cuts rendered yet.</p>')+'</div><section class="ne-release-studio"><div class="cr-kicker">CROWTINUOS PREMIERE & RELEASE STUDIO</div><h3>Prepare the official podcast episode</h3><p class="ne-small">This updates the one official episode already linked to this Crowtinuous story. The selected finished cut is copied to listener-accessible audio storage; your private production originals stay untouched. Creator credits are added to the show notes automatically.</p>'+(!officialEpisode?'<p class="ne-muted">This project does not yet have an official podcast episode linked. Create or link its episode before release preparation.</p>':'<div class="ne-release-linked"><b>Official episode · '+esc(officialEpisode.title)+'</b><span class="cr-pill">'+esc(officialEpisode.status)+'</span></div><form class="ne-release-form" data-ne-release-form><label>Finished cut<select name="final_cut_id" required><option value="">Choose an approved final cut</option>'+((finalCuts||[]).map(c=>'<option value="'+c.id+'" '+(c.id===finalCuts[0]?.id?'selected':'')+'>Version '+c.version+' · '+esc(c.title)+' · '+c.duration_seconds+' sec</option>').join(''))+'</select></label><label>Episode title<input name="title" maxlength="180" required value="'+esc(officialEpisode.title)+'"></label><div class="ne-release-fields"><label>Season number<input type="number" name="season_number" min="1" max="999" value="'+(officialEpisode.season_number||1)+'"></label><label>Episode number<input type="number" name="episode_number" min="1" max="99999" value="'+(officialEpisode.episode_number||'')+'"></label></div><label>Episode description<textarea name="description" maxlength="5000" rows="3">'+esc(officialEpisode.description||p.public_description||p.premise||'')+'</textarea></label><label>Show notes<textarea name="show_notes" maxlength="12000" rows="5" placeholder="Episode summary, chapters, links and listener information…">'+esc(officialEpisode.show_notes||'')+'</textarea></label><label>Premiere date & time<input type="datetime-local" name="scheduled_at" value="'+(officialEpisode.scheduled_at?new Date(officialEpisode.scheduled_at).toISOString().slice(0,16):'')+'"></label><label class="ne-release-explicit"><input type="checkbox" name="is_explicit" '+(officialEpisode.is_explicit?'checked':'')+'> This episode contains explicit content</label><div class="ne-release-actions"><button type="button" class="cr-btn alt" data-ne-release-action="draft" '+(!(finalCuts||[]).length?'disabled':'')+'>Save episode draft</button><button type="button" class="cr-btn alt" data-ne-release-action="schedule" '+(!(finalCuts||[]).length?'disabled':'')+'>Schedule premiere</button><button type="button" class="cr-btn" data-ne-release-action="publish" '+(!(finalCuts||[]).length?'disabled':'')+'>Publish episode now</button></div><p class="ne-status" data-ne-release-status role="status"></p></form>')+'</section></section>';
 html+='<section class="ne-collaboration"><div class="cr-kicker">CROWTINUOS COLLABORATION</div><h3>Writers’ Room</h3><p class="ne-small">Discuss story choices, submit proposed edits for review, and keep approved decisions visible to the whole team.</p><form data-ne-collab-form class="ne-document-form"><label>Entry type<select name="entry_type"><option value="comment">Comment / discussion</option><option value="suggestion">Suggest a document edit</option><option value="decision">Official decision (editors only)</option></select></label><label>Related Story Bible entry<select name="document_id"><option value="">General discussion / decision log</option>'+((documents||[]).map(d=>'<option value="'+d.id+'">'+esc(d.title)+'</option>').join(''))+'</select></label><label>Message<textarea name="body" maxlength="4000" rows="3" required placeholder="Share context, ask a question, or record a decision…"></textarea></label><div data-ne-suggestion-fields hidden><label>Proposed replacement title<input name="proposed_title" maxlength="140" placeholder="Optional title change"></label><label>Proposed replacement content<textarea name="proposed_content" maxlength="8000" rows="4" placeholder="Full replacement content for this Story Bible entry"></textarea></label></div><button class="cr-btn" type="submit">Post to Writers’ Room</button><p class="ne-status" data-ne-collab-status role="status"></p></form><div class="ne-collab-list">'+((collab||[]).length?(collab||[]).map(c=>'<article class="ne-collab-card"><div class="ne-document-meta"><span class="cr-pill">'+esc(c.entry_type)+'</span><small>'+new Date(c.created_at).toLocaleString()+'</small><span class="cr-pill">'+esc(c.status)+'</span></div><p>'+esc(c.body)+'</p>'+(c.document_id?'<small>Story Bible: '+esc((documents||[]).find(d=>d.id===c.document_id)?.title||'Entry')+'</small>':'')+(c.entry_type==='suggestion'?'<div class="ne-collab-proposal"><b>Proposed edit</b>'+(c.proposed_title?'<p>'+esc(c.proposed_title)+'</p>':'')+'<p>'+esc(c.proposed_content||'')+'</p></div>':'')+(c.entry_type==='suggestion'&&c.status==='open'&&(p.owner_id===user.id||['editor','story_director'].includes((members||[]).find(m=>m.user_id===user.id)?.role))?'<div class="ne-document-actions"><button type="button" class="cr-btn" data-ne-collab-approve="'+c.id+'">Approve & apply</button><button type="button" class="cr-btn alt" data-ne-collab-reject="'+c.id+'">Reject</button></div>':'')+'</article>').join(''):'<p class="ne-muted">No collaboration entries yet. Start the first discussion.</p>')+'</div></section>';
 host.querySelector('[data-ne-award-nominate]')?.addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget,status=form.querySelector('[data-ne-award-status]'),fd=new FormData(form);
  const nominee=String(fd.get('nominee_id')||''),category=String(fd.get('category')||'');
  if(!nominee||nominee===user.id){status.textContent='Choose another eligible creator.';return}
  const result=await DB().from('neverending_award_nominations').insert({period_start:awardPeriod,category,project_id:p.id,nominee_id:nominee,nominated_by:user.id});
  if(result.error){status.textContent='Nomination could not be saved: '+result.error.message;return}
  status.textContent='Nomination submitted. Refreshing the recognition board…';await loadLedger();
 });
 host.querySelectorAll('[data-ne-award-vote]').forEach(button=>button.addEventListener('click',async()=>{
  button.disabled=true;const nominationId=button.dataset.neAwardVote,category=button.dataset.category;
  const result=await DB().from('neverending_award_votes').insert({nomination_id:nominationId,voter_id:user.id,period_start:awardPeriod,category});
  if(result.error){button.disabled=false;const panel=host.querySelector('.ne-recognition-panel .ne-analytics-disclaimer');if(panel)panel.textContent='Vote not recorded: '+result.error.message;return}
  button.textContent='Voted';const panel=host.querySelector('.ne-recognition-panel .ne-analytics-disclaimer');if(panel)panel.textContent='Your vote has been recorded. Refresh the board to see updated totals.';
 }));
 host.querySelectorAll('[data-ne-release-action]').forEach(button=>button.addEventListener('click',async()=>{
  if(!officialEpisode||!isEditor)return;
  const form=host.querySelector('[data-ne-release-form]'),fd=new FormData(form),status=form.querySelector('[data-ne-release-status]'),action=button.dataset.neReleaseAction;
  const cut=(finalCuts||[]).find(x=>x.id===fd.get('final_cut_id'));if(!cut){status.textContent='Choose a rendered final cut first.';return}
  const title=String(fd.get('title')||'').trim();if(!title){status.textContent='Enter an episode title.';return}
  const scheduledRaw=String(fd.get('scheduled_at')||''),scheduled=scheduledRaw?new Date(scheduledRaw):null;
  if(action==='schedule'&&(!scheduled||Number.isNaN(scheduled.getTime())||scheduled.getTime()<=Date.now()+60000)){status.textContent='Choose a premiere time at least one minute in the future.';return}
  if(action==='publish'&&scheduled&&scheduled.getTime()>Date.now()){status.textContent='The selected premiere time is in the future. Choose Schedule Premiere instead, or clear the date to publish now.';return}
  button.disabled=true;host.querySelectorAll('[data-ne-release-action]').forEach(b=>b.disabled=true);
  try{
   if(action==='publish'){const show=await DB().from('podcasts').select('id,status').eq('id',p.podcast_id).maybeSingle();if(show.error)throw show.error;if(show.data?.status!=='published')throw Error('Publish the linked podcast show before publishing this episode. You can still save a draft or schedule the premiere.')}
   let audioUrl=officialEpisode.audio_url||null;
   if(action!=='draft'){
    status.textContent='Preparing the listener-ready episode audio…';
    const source=await signedAudio(cut.master_audio_path),audioBlob=new Blob([source],{type:'audio/wav'}),publicPath=user.id+'/crowtinuos/'+p.id+'/episode-'+officialEpisode.id+'-cut-'+cut.version+'-'+crypto.randomUUID()+'.wav';
    const uploaded=await DB().storage.from('crowrules-podcast-published').upload(publicPath,audioBlob,{contentType:'audio/wav',upsert:false});if(uploaded.error)throw uploaded.error;
    audioUrl=DB().storage.from('crowrules-podcast-published').getPublicUrl(publicPath).data.publicUrl;
   }
   const ordered=(cut.source_snapshot||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));
   const credits=ordered.map(item=>{const take=(sceneRecordings||[]).find(t=>t.id===item.take_id),creator=take?.submitted_by;return creator?{creator,name:teamNames.get(creator)||'Podcasting creator',scene:item.scene_title||'Scene',take:item.take_number||1}:null}).filter(Boolean);
   const creditLines=[...new Map(credits.map(c=>[c.creator,c.name])).values()];
   const creditBlock='\n\n---\nCreator credits\n'+credits.map(c=>c.name+' — '+c.scene+' (Take '+c.take+')').join('\n')+'\nAll participating voices are credited. Original contributors remain part of this story.';
   const notes=String(fd.get('show_notes')||'').trim().replace(/\n\nCreator credits[\s\S]*$/i,'')+creditBlock;
   const update={title,description:String(fd.get('description')||'').trim(),season_number:fd.get('season_number')?Number(fd.get('season_number')):null,episode_number:fd.get('episode_number')?Number(fd.get('episode_number')):null,show_notes:notes,audio_url:audioUrl,duration_seconds:cut.duration_seconds,artwork_url:p.cover_image_path?DB().storage.from('neverending-artwork').getPublicUrl(p.cover_image_path).data.publicUrl:null,is_explicit:fd.get('is_explicit')==='on',scheduled_at:action==='schedule'?scheduled.toISOString():null,release_date:action==='schedule'?scheduled.toISOString().slice(0,10):action==='publish'?new Date().toISOString().slice(0,10):null,status:action==='publish'?'published':action==='schedule'?'scheduled':'draft',production_stage:action==='publish'?'published':action==='schedule'?'scheduled':'review',is_published:action==='publish',published_at:action==='publish'?new Date().toISOString():null,is_active:true};
   status.textContent='Saving official episode metadata and creator credits…';
   const {error}=await DB().from('podcast_episodes').update(update).eq('id',officialEpisode.id).eq('podcast_id',p.podcast_id);if(error)throw error;
   const label=action==='publish'?'Episode published':action==='schedule'?'Premiere scheduled':'Episode draft saved';
   status.textContent=label+'. Audio, cover artwork, show notes and '+creditLines.length+' creator credit(s) are attached to the official episode.';
   await refresh();
  }catch(error){status.textContent='Release preparation failed: '+(error.message||String(error))}
  finally{host.querySelectorAll('[data-ne-release-action]').forEach(b=>b.disabled=false)}
 }));
 const finalCutForm=host.querySelector('[data-ne-final-cut-form]');
 if(finalCutForm)finalCutForm.addEventListener('submit',async ev=>{
  ev.preventDefault();if(!isEditor)return;
  const fd=new FormData(finalCutForm),status=finalCutForm.querySelector('[data-ne-cut-status]'),button=finalCutForm.querySelector('button[type=submit]');
  const selected=[...finalCutForm.querySelectorAll('[data-ne-cut-select]:checked')].map(el=>{const t=(sceneRecordings||[]).find(x=>x.id===el.value),order=Number(finalCutForm.querySelector('[data-ne-cut-order="'+el.value+'"]')?.value||0);return {take:t,order}}).filter(x=>x.take).sort((a,b)=>a.order-b.order);
  if(!selected.length){status.textContent='Select at least one approved take.';return}
  if(selected.some((x,i)=>!Number.isInteger(x.order)||x.order<1||(i&&x.order===selected[i-1].order))){status.textContent='Give every selected take a unique sequence position.';return}
  const sfx=fd.get('sound_effect');if(sfx instanceof File&&sfx.size>50*1024*1024){status.textContent='Sound effect files must be 50 MB or smaller.';return}
  if(sfx instanceof File&&sfx.size&&!sfx.type.startsWith('audio/')){status.textContent='Choose an audio sound effect.';return}
  button.disabled=true;let audioContext=null;
  try{
   status.textContent='Preparing approved performances…';
   audioContext=new (window.AudioContext||window.webkitAudioContext)();
   const decoded=[];
   for(let i=0;i<selected.length;i++){status.textContent='Loading take '+(i+1)+' of '+selected.length+'…';decoded.push(await audioContext.decodeAudioData(await signedAudio(selected[i].take.audio_path)))}
   const fadeMs=Math.max(0,Math.min(5000,Number(fd.get('transition_ms')||0))),fade=fadeMs/1000;
   const starts=[],durations=decoded.map(b=>b.duration);let total=0;
   for(let i=0;i<decoded.length;i++){starts[i]=i?Math.max(0,total-Math.min(fade,durations[i-1]*0.45,durations[i]*0.45)):0;total=starts[i]+durations[i]}
   if(total>3600)throw Error('Final cuts are limited to one hour in this browser editor.');
   const rate=audioContext.sampleRate,channels=Math.max(1,Math.min(2,...decoded.map(b=>b.numberOfChannels))),frames=Math.ceil(total*rate);
   const offline=new OfflineAudioContext(channels,frames,rate);
   decoded.forEach((buffer,i)=>{const source=offline.createBufferSource(),gain=offline.createGain();source.buffer=buffer;source.connect(gain);gain.connect(offline.destination);const fadeIn=i?Math.min(fade,durations[i-1]*0.45,durations[i]*0.45):0,fadeOut=i<decoded.length-1?Math.min(fade,durations[i]*0.45,durations[i+1]*0.45):0;gain.gain.setValueAtTime(i?0:1,starts[i]);if(fadeIn)gain.gain.linearRampToValueAtTime(1,starts[i]+fadeIn);if(fadeOut){gain.gain.setValueAtTime(1,starts[i]+durations[i]-fadeOut);gain.gain.linearRampToValueAtTime(0,starts[i]+durations[i])}source.start(starts[i])});
   let sfxPath=null;
   if(sfx instanceof File&&sfx.size){status.textContent='Mixing sound effect…';const sfxBuffer=await audioContext.decodeAudioData(await sfx.arrayBuffer()),source=offline.createBufferSource(),gain=offline.createGain();source.buffer=sfxBuffer;gain.gain.value=Math.max(0,Math.min(1,Number(fd.get('sound_effect_volume')||0)));source.connect(gain);gain.connect(offline.destination);source.start(0);sfxPath=p.id+'/'+user.id+'/final-cuts/sfx-'+crypto.randomUUID()+'-'+sfx.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await DB().storage.from(BUCKET).upload(sfxPath,sfx,{contentType:sfx.type,upsert:false});if(up.error)throw up.error}
   status.textContent='Rendering the mixed WAV…';const rendered=await offline.startRendering(),wav=wavBlob(rendered);if(wav.size>450*1024*1024)throw Error('Rendered WAV exceeds the 450 MB browser upload limit.');
   const {data:last,error:versionError}=await DB().from('crowtinuos_final_cuts').select('version').eq('project_id',p.id).order('version',{ascending:false}).limit(1).maybeSingle();if(versionError)throw versionError;
   const version=(last?.version||0)+1,path=p.id+'/'+user.id+'/final-cuts/version-'+version+'-'+crypto.randomUUID()+'.wav';
   status.textContent='Saving private final cut version '+version+'…';const up=await DB().storage.from(BUCKET).upload(path,wav,{contentType:'audio/wav',upsert:false});if(up.error)throw up.error;
   const sourceSnapshot=selected.map(x=>({take_id:x.take.id,scene_id:x.take.scene_id,take_number:x.take.take_number,scene_title:(scenes||[]).find(sc=>sc.id===x.take.scene_id)?.title||'Scene',order:x.order}));
   const {error}=await DB().from('crowtinuos_final_cuts').insert({project_id:p.id,version,title:String(fd.get('title')||'Final Cut').trim(),source_take_ids:selected.map(x=>x.take.id),source_snapshot:sourceSnapshot,transition_ms:fadeMs,sound_effect_path:sfxPath,sound_effect_volume:Number(fd.get('sound_effect_volume')||0),master_audio_path:path,duration_seconds:Math.max(1,Math.round(rendered.duration)),created_by:user.id});
   if(error)throw error;
   status.textContent='Final cut version '+version+' rendered and saved. Original approved takes are unchanged.';await loadLedger();
  }catch(error){status.textContent='Could not render final cut: '+(error.message||String(error))}
  finally{if(audioContext)await audioContext.close().catch(()=>{});button.disabled=false}
 });
 for(const cut of (finalCuts||[])){const {data,error}=await DB().storage.from(BUCKET).createSignedUrl(cut.master_audio_path,3600);const audio=host.querySelector('[data-ne-final-cut-audio="'+cut.id+'"]'),download=host.querySelector('[data-ne-final-cut-download="'+cut.id+'"]');if(data?.signedUrl){if(audio)audio.src=data.signedUrl;if(download){download.href=data.signedUrl;download.download='crowtinuos-final-cut-v'+cut.version+'.wav'}}}
 const collabForm=host.querySelector('[data-ne-collab-form]');
 if(collabForm){const type=collabForm.elements.entry_type,fields=collabForm.querySelector('[data-ne-suggestion-fields]');type.addEventListener('change',()=>{fields.hidden=type.value!=='suggestion';collabForm.elements.proposed_content.required=type.value==='suggestion'});collabForm.addEventListener('submit',async ev=>{ev.preventDefault();const fd=new FormData(collabForm),kind=String(fd.get('entry_type')),docId=String(fd.get('document_id')||'')||null,body=String(fd.get('body')).trim(),proposal=String(fd.get('proposed_content')||'').trim(),status=collabForm.querySelector('[data-ne-collab-status]'),button=collabForm.querySelector('button[type=submit]');if(kind==='suggestion'&&(!docId||!proposal)){status.textContent='Choose a Story Bible entry and provide the proposed replacement content.';return}button.disabled=true;status.textContent='Posting…';const payload={project_id:p.id,document_id:docId,entry_type:kind,body,author_id:user.id,proposed_title:String(fd.get('proposed_title')||'').trim()||null,proposed_content:proposal||null};const {error}=await DB().from('crowtinuos_collaboration').insert(payload);if(error){status.textContent='Could not post: '+error.message;button.disabled=false;return}await loadLedger()})}
 async function reviewCrowtinuousSuggestion(id,approved){const {error}=await DB().rpc('crowtinuos_review_suggestion',{p_entry_id:id,p_decision:approved?'approved':'rejected'});if(error){alert('Could not record review: '+error.message);return}await loadLedger()}
 host.querySelectorAll('[data-ne-collab-approve]').forEach(b=>b.addEventListener('click',()=>reviewCrowtinuousSuggestion(b.dataset.neCollabApprove,true)));
 host.querySelectorAll('[data-ne-collab-reject]').forEach(b=>b.addEventListener('click',()=>reviewCrowtinuousSuggestion(b.dataset.neCollabReject,false)));
 html+='<section class="ne-live-room"><div class="cr-kicker">CROWTINUOS LIVE SESSION</div><h3>Live Writers’ Room</h3><p class="ne-small">See who is in the room, notice when collaborators are typing, and keep shared session notes in sync.</p><div class="ne-live-presence"><b>In the room</b><div data-ne-live-people><span class="ne-muted">Connecting…</span></div><p data-ne-live-typing class="ne-live-typing" aria-live="polite"></p></div><form data-ne-session-notes class="ne-document-form"><label>Shared session notes<textarea name="content" maxlength="12000" rows="7" placeholder="Capture the scene ideas, open questions, decisions to revisit, and next steps…">'+esc(sessionNotes?.content||'')+'</textarea></label><div class="ne-document-actions"><button type="submit" class="cr-btn">Save shared notes</button><small data-ne-session-status class="ne-muted">'+(sessionNotes?.updated_at?'Last saved '+new Date(sessionNotes.updated_at).toLocaleString():'Not saved yet')+'</small></div></form></section>';
 html+='<div class="ne-assembly-queue"><b>Master episode assembly queue</b>'+(pending?'<button type="button" id="ne-assemble-next">Assemble next approved contribution</button>':'')+(jobs||[]).map(j=>'<p>Version '+j.target_version+' · '+esc(j.status)+' · '+j.attempt_count+' attempt(s)'+(j.last_error?' · '+esc(j.last_error):'')+'</p>').join('')+((jobs||[]).length?'':'<p>No approved segments are waiting for assembly.</p>')+'<small>Assembly creates a new WAV master, retains previous versions, and updates the same official episode. Original creator recordings remain unchanged.</small></div><p class="ne-small">Large or very long masters may require the dedicated server-side worker.</p>';
 host.innerHTML=html;
 const sessionForm=host.querySelector('[data-ne-session-notes]');
 if(sessionForm)sessionForm.addEventListener('submit',async ev=>{ev.preventDefault();const button=sessionForm.querySelector('button[type=submit]'),status=sessionForm.querySelector('[data-ne-session-status]'),content=String(new FormData(sessionForm).get('content')||'');button.disabled=true;status.textContent='Saving…';const {error}=await DB().from('crowtinuos_session_notes').upsert({project_id:p.id,content,updated_by:user.id},{onConflict:'project_id'});if(error){status.textContent='Could not save: '+error.message;button.disabled=false;return}status.textContent='Saved just now';button.disabled=false});
 if(liveRoomChannel){try{await DB().removeChannel(liveRoomChannel)}catch(e){}liveRoomChannel=null}
 const livePeople=host.querySelector('[data-ne-live-people]'),liveTyping=host.querySelector('[data-ne-live-typing]');
 const renderLivePeople=()=>{if(!livePeople||!liveRoomChannel)return;const state=liveRoomChannel.presenceState(),people=Object.values(state).flat().filter(x=>x.user_id);livePeople.innerHTML=people.length?people.map(x=>'<span class="ne-live-person"><i></i>'+esc(x.user_label||'Creator')+(x.user_id===user.id?' (you)':'')+'</span>').join(''):'<span class="ne-muted">You are the first one here.</span>'};
 const liveTopic='crowtinuos:'+p.id;
 liveRoomChannel=DB().channel(liveTopic,{config:{private:true,presence:{key:user.id+'-'+(window.crypto?.randomUUID?.()||Date.now()+'-'+Math.random())}}})
 .on('presence',{event:'sync'},renderLivePeople)
 .on('broadcast',{event:'typing'},({payload})=>{if(!liveTyping||payload?.user_id===user.id)return;liveTyping.textContent=payload?.typing?(payload.user_label||'A collaborator')+' is writing…':''})
 .on('postgres_changes',{event:'*',schema:'public',table:'crowtinuos_session_notes',filter:'project_id=eq.'+p.id},payload=>{const area=sessionForm?.elements.content,status=sessionForm?.querySelector('[data-ne-session-status]');if(payload.new&&area&&document.activeElement!==area){area.value=payload.new.content||'';if(status)status.textContent='Updated by a collaborator · '+new Date(payload.new.updated_at).toLocaleTimeString()}})
 .on('postgres_changes',{event:'*',schema:'public',table:'crowtinuos_scenes',filter:'project_id=eq.'+p.id},()=>{loadLedger()})
 .on('postgres_changes',{event:'*',schema:'public',table:'crowtinuos_scene_recordings',filter:'project_id=eq.'+p.id},()=>{loadLedger()});
 liveRoomChannel.subscribe(async status=>{if(status==='SUBSCRIBED'){await liveRoomChannel.track({user_id:user.id,user_label:user.user_metadata?.display_name||user.user_metadata?.full_name||user.user_metadata?.username||'Creator',joined_at:new Date().toISOString()});renderLivePeople()}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){if(livePeople)livePeople.textContent='Live presence is temporarily unavailable.'}});
 let lastTypingAt=0,typingTimer=null;
 const sessionArea=sessionForm?.elements.content;
 const sendTypingOff=()=>{if(typingTimer){clearTimeout(typingTimer);typingTimer=null}if(liveRoomChannel)liveRoomChannel.send({type:'broadcast',event:'typing',payload:{user_id:user.id,typing:false}})};
 if(sessionArea){sessionArea.addEventListener('input',()=>{const now=Date.now();if(now-lastTypingAt>1200&&liveRoomChannel){lastTypingAt=now;liveRoomChannel.send({type:'broadcast',event:'typing',payload:{user_id:user.id,user_label:user.user_metadata?.display_name||user.user_metadata?.full_name||'A collaborator',typing:true}})}if(typingTimer)clearTimeout(typingTimer);typingTimer=setTimeout(sendTypingOff,1800)});sessionArea.addEventListener('blur',sendTypingOff)}
 host.querySelectorAll('[data-ne-scene-script]').forEach(form=>form.addEventListener('submit',async ev=>{ev.preventDefault();const fd=new FormData(form),status=form.querySelector('[data-ne-script-status]'),button=form.querySelector('button[type=submit]');button.disabled=true;const {error}=await DB().from('crowtinuos_scenes').update({script_text:String(fd.get('script_text')||''),director_notes:String(fd.get('director_notes')||''),updated_by:user.id}).eq('id',form.dataset.neSceneScript).eq('project_id',p.id);if(error){status.textContent='Could not save: '+error.message;button.disabled=false;return}status.textContent='Saved';button.disabled=false}));
 host.querySelectorAll('[data-ne-scene-take]').forEach(form=>form.addEventListener('submit',async ev=>{ev.preventDefault();const fd=new FormData(form),file=fd.get('audio'),status=form.querySelector('[data-ne-take-status]'),button=form.querySelector('button[type=submit]');if(!(file instanceof File)||!file.size){status.textContent='Choose an audio file first.';return}if(file.size>100*1024*1024){status.textContent='Audio files must be 100 MB or smaller.';return}if(!file.type.startsWith('audio/')){status.textContent='Choose a supported audio file.';return}button.disabled=true;status.textContent='Uploading securely…';const sceneId=form.dataset.neSceneTake,path=p.id+'/'+user.id+'/scene-takes/'+sceneId+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const {error:up}=await DB().storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(up){status.textContent='Upload failed: '+up.message;button.disabled=false;return}const {data:last,error:qe}=await DB().from('crowtinuos_scene_recordings').select('take_number').eq('scene_id',sceneId).order('take_number',{ascending:false}).limit(1).maybeSingle();if(qe){status.textContent='Audio uploaded but take registration failed: '+qe.message;button.disabled=false;return}const {error}=await DB().from('crowtinuos_scene_recordings').insert({project_id:p.id,scene_id:sceneId,take_number:(last?.take_number||0)+1,audio_path:path,mime_type:file.type,duration_seconds:0,submitted_by:user.id,status:'submitted',director_note:String(fd.get('note')||'').trim()});if(error){status.textContent='Audio uploaded but take registration failed: '+error.message;button.disabled=false;return}await loadLedger() }));
 host.querySelectorAll('[data-ne-take-review]').forEach(button=>button.addEventListener('click',async()=>{if(!isEditor)return;const note=host.querySelector('[data-ne-review-note="'+button.dataset.neTakeReview+'"]')?.value||'';button.disabled=true;const {error}=await DB().from('crowtinuos_scene_recordings').update({status:button.dataset.decision,director_note:note,reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq('id',button.dataset.neTakeReview).eq('project_id',p.id);if(error){alert('Review failed: '+error.message);button.disabled=false;return}await loadLedger()}));
 const sceneForm=host.querySelector('[data-ne-scene-form]');
 if(sceneForm)sceneForm.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),status=form.querySelector('[data-ne-scene-status]'),button=form.querySelector('button[type=submit]');button.disabled=true;status.textContent='Adding scene…';const {error}=await DB().from('crowtinuos_scenes').insert({project_id:p.id,sequence_no:Number(fd.get('sequence_no')),title:String(fd.get('title')||'').trim(),synopsis:String(fd.get('synopsis')||'').trim(),story_document_id:fd.get('story_document_id')||null,assigned_to:fd.get('assigned_to')||null,status:'idea',created_by:user.id,updated_by:user.id});if(error){status.textContent='Could not add scene: '+error.message;button.disabled=false;return}await loadLedger()});
 host.querySelectorAll('[data-ne-scene-update]').forEach(form=>form.addEventListener('submit',async ev=>{ev.preventDefault();const fd=new FormData(form),button=form.querySelector('button[type=submit]');button.disabled=true;const {error}=await DB().from('crowtinuos_scenes').update({assigned_to:fd.get('assigned_to')||null,status:fd.get('status'),updated_by:user.id}).eq('id',form.dataset.neSceneUpdate).eq('project_id',p.id);if(error){alert('Could not update scene: '+error.message);button.disabled=false;return}await loadLedger()}));
 const docForm=host.querySelector('[data-ne-document-form]');
 if(docForm)docForm.addEventListener('submit',async ev=>{ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),status=form.querySelector('[data-ne-document-status]'),button=form.querySelector('button[type=submit]');button.disabled=true;status.textContent='Saving to the shared story bible…';try{const {error}=await DB().from('neverending_story_documents').insert({project_id:p.id,doc_type:fd.get('doc_type'),title:String(fd.get('title')).trim(),content:String(fd.get('content')).trim(),created_by:user.id});if(error)throw error;await loadLedger();}catch(e){status.textContent='Could not save: '+(e.message||String(e));button.disabled=false}});
 host.querySelectorAll('[data-ne-version-restore]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Restore this previous version? The current version will first be saved in history.'))return;button.disabled=true;const {error}=await DB().rpc('neverending_restore_story_document_version',{p_version_id:button.dataset.neVersionRestore});if(error){alert('Could not restore version: '+error.message);button.disabled=false;return}await loadLedger()}));
 host.querySelectorAll('[data-ne-document-delete]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Delete this story bible entry?'))return;button.disabled=true;const {error}=await DB().from('neverending_story_documents').delete().eq('id',button.dataset.neDocumentDelete).eq('project_id',p.id);if(error){alert('Could not delete: '+error.message);button.disabled=false;return}await loadLedger()}));
 host.querySelectorAll('[data-ne-document-edit]').forEach(button=>button.addEventListener('click',async()=>{const doc=(documents||[]).find(d=>d.id===button.dataset.neDocumentEdit);if(!doc)return;const title=prompt('Edit title',doc.title);if(title===null)return;const content=prompt('Edit details',doc.content);if(content===null)return;if(!title.trim()||!content.trim()){alert('Title and details cannot be empty.');return}button.disabled=true;const {error}=await DB().from('neverending_story_documents').update({title:title.trim(),content:content.trim()}).eq('id',doc.id).eq('project_id',p.id);if(error){alert('Could not update: '+error.message);button.disabled=false;return}await loadLedger()}));
 if(p.current_master_path){const {data:masterUrl}=await DB().storage.from(BUCKET).createSignedUrl(p.current_master_path,3600);const master=$('#ne-master-audio');if(master&&masterUrl?.signedUrl)master.src=masterUrl.signedUrl}
 for(const take of (sceneRecordings||[])){const {data,error}=await DB().storage.from(BUCKET).createSignedUrl(take.audio_path,3600);const audio=host.querySelector('[data-ne-take-audio="'+take.id+'"]');if(audio&&data?.signedUrl)audio.src=data.signedUrl}
 for(const s of (segments||[])){const {data,error}=await DB().storage.from(BUCKET).createSignedUrl(s.audio_path,3600);const audio=host.querySelector('[data-ne-audio="'+s.id+'"]');if(audio&&data?.signedUrl)audio.src=data.signedUrl}
}
async function create(ev){
 ev.preventDefault();if(!user){msg('#ne-project-status','Sign in first.');return}
 const fd=new FormData(ev.currentTarget),title=String(fd.get('title')||'').trim(),premise=String(fd.get('premise')||'').trim();
 if(!title||!premise)return;
 const status=$('#ne-project-status');if(status)status.textContent='Creating your dedicated podcast and its one official episode…';
 const member=await DB().from('members').select('id').eq('user_id',user.id).maybeSingle();
 if(member.error||!member.data){msg('#ne-project-status','A CrowRules creator profile is required before starting a Crowtinuous podcast. Complete your creator profile, then try again.');return}
 const creator=await DB().from('creators').select('id,name,display_name').eq('member_id',member.data.id).eq('is_active',true).order('created_at').limit(1).maybeSingle();
 if(creator.error||!creator.data){msg('#ne-project-status','Your account does not have an active creator record yet. Finish creator onboarding before creating a podcast.');return}
 const suffix=crypto.randomUUID().slice(0,8),slugBase=title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,64)||'neverending';
 const show=await DB().from('podcasts').insert({creator_id:creator.data.id,title,slug:slugBase+'-'+suffix,category:'Collaborative Storytelling',description:premise,status:'draft',show_format:'Crowtinuous'}).select('id').single();
 if(show.error){msg('#ne-project-status','Could not create the dedicated podcast: '+fail('Create podcast',show.error));return}
 const target=fd.get('target')==='flex'?5:Number(fd.get('target'));
 const project=await DB().from('neverending_projects').insert({owner_id:user.id,podcast_id:show.data.id,title,premise,genre:String(fd.get('genre')),visibility:'private',status:'active',contribution_target_minutes:target,handoff_note:String(fd.get('handoff')||'')}).select().single();
 if(project.error){await DB().from('podcasts').delete().eq('id',show.data.id);msg('#ne-project-status','Podcast was created, but the Crowtinuous project could not be created: '+fail('Create project',project.error));return}
 const episode=await DB().from('podcast_episodes').insert({podcast_id:show.data.id,title,slug:'neverending-'+project.data.id.slice(0,8),description:premise,show_notes:'One continuous collaborative episode. Each approved creator contribution continues the same story in order.',season_number:1,episode_number:1,status:'draft',is_published:false,is_active:true,access_level:'free',production_stage:'recording'}).select('id').single();
 if(episode.error){await DB().from('neverending_projects').delete().eq('id',project.data.id);await DB().from('podcasts').delete().eq('id',show.data.id);msg('#ne-project-status','The project could not create its single official episode: '+fail('Create episode',episode.error));return}
 const linked=await DB().from('neverending_projects').update({podcast_episode_id:episode.data.id}).eq('id',project.data.id).eq('owner_id',user.id);
 if(linked.error){msg('#ne-project-status','Podcast and episode were created, but linking failed: '+fail('Link episode',linked.error));return}
 const turn=await DB().from('neverending_turns').insert({project_id:project.data.id,turn_number:1,status:'available',handoff_note:String(fd.get('handoff')||premise)});
 const claimedIdea=sessionStorage.getItem('cr_crowtinuous_claimed_idea');if(claimedIdea){const linkedIdea=await DB().rpc('crowtinuous_link_claimed_idea',{p_idea_id:claimedIdea,p_project_id:project.data.id});if(linkedIdea.error){msg('#ne-project-status','Your project was created, but linking the claimed community idea failed: '+fail('Link community idea',linkedIdea.error));return}sessionStorage.removeItem('cr_crowtinuous_claimed_idea');}
 if(turn.error){msg('#ne-project-status','Podcast and episode exist, but the first contribution turn could not be created: '+fail('Create first turn',turn.error));return}
 await DB().from('neverending_activity').insert({project_id:project.data.id,actor_id:user.id,event_type:'project_created',details:{title,podcast_id:show.data.id,episode_id:episode.data.id}});
 activeId=project.data.id;ev.currentTarget.reset();await refresh();msg('#ne-project-status','Crowtinuous podcast created with exactly one official episode draft. Invite creators or claim the first turn.');
}
async function invite(){
 const p=active(),id=$('#ne-invite-user')?.value.trim();if(!p||!id){msg('#ne-invite-status','Open a project and enter the creator profile UUID.');return}
 if(id===user.id){msg('#ne-invite-status','You are already the project owner.');return}
 const {data:profile,error:pe}=await DB().from('podcasting_member_directory').select('user_id,display_name,username').eq('user_id',id).eq('membership_type','Creator').maybeSingle();
 if(pe||!profile){msg('#ne-invite-status','No Podcasting creator profile found for that ID.');return}
 const existing=await DB().from('neverending_members').select('invitation_status').eq('project_id',p.id).eq('user_id',id).maybeSingle();
 if(existing.data){msg('#ne-invite-status','This creator already has a team membership or invitation ('+existing.data.invitation_status+').');return}
 const {error}=await DB().from('neverending_members').insert({project_id:p.id,user_id:id,role:'contributor',invited_by:user.id,invitation_status:'pending'});
 msg('#ne-invite-status',error?'Could not send invitation: '+fail('Invite creator',error):'Invitation sent to '+(profile.display_name||profile.username||'creator')+'.');
 if(!error){$('#ne-invite-user').value='';if($('#ne-invite-button'))$('#ne-invite-button').disabled=true;await loadInvitations()}
}
async function loadNotifications(){
 const host=$('#ne-notification-list'),count=$('#ne-notification-count');if(!host||!user)return;
 const {data:rows,error}=await DB().from('neverending_notifications').select('id,project_id,activity_id,created_at,read_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
 if(error){host.innerHTML='<p class="ne-muted">Notifications unavailable: '+esc(error.message)+'</p>';return}
 const ids=[...new Set((rows||[]).map(x=>x.activity_id))],projectIds=[...new Set((rows||[]).map(x=>x.project_id))];
 const [activityResult,projectResult]=await Promise.all([
  ids.length?DB().from('neverending_activity').select('id,actor_id,event_type,summary,created_at').in('id',ids):Promise.resolve({data:[]}),
  projectIds.length?DB().from('neverending_projects').select('id,title').in('id',projectIds):Promise.resolve({data:[]})
 ]);
 const activities=new Map((activityResult.data||[]).map(x=>[x.id,x])),projectMap=new Map((projectResult.data||[]).map(x=>[x.id,x.title]));
 const actorIds=[...new Set((activityResult.data||[]).map(x=>x.actor_id).filter(Boolean))];
 const profiles=actorIds.length?await DB().from('podcasting_profiles').select('id,display_name,username').in('id',actorIds):{data:[]};
 const names=new Map((profiles.data||[]).map(x=>[x.id,x.display_name||x.username||'A creator']));
 const unread=(rows||[]).filter(x=>!x.read_at).length;if(count)count.textContent=unread+' unread';
 host.innerHTML=(rows||[]).map(n=>{const a=activities.get(n.activity_id),title=projectMap.get(n.project_id)||'Crowtinuous project';return '<article class="ne-notification '+(n.read_at?'is-read':'is-unread')+'"><span class="ne-notification-dot"></span><div class="ne-notification-copy"><b>'+esc(a?.summary||'A Crowtinuous project was updated.')+'</b><p>'+esc(title)+' · '+esc(names.get(a?.actor_id)||'Project activity')+'</p><small>'+new Date(n.created_at).toLocaleString()+'</small></div><div class="ne-notification-actions"><button type="button" data-notification-open="'+n.project_id+'">Open story</button>'+(n.read_at?'':'<button type="button" data-notification-read="'+n.id+'">Mark read</button>')+'</div></article>'}).join('')||'<p class="ne-muted">You’re all caught up. New project activity will appear here.</p>';
}
async function markNotificationRead(id){
 const {error}=await DB().from('neverending_notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',user.id);
 if(error){msg('#ne-notification-status','Could not update notification: '+error.message);return}await loadNotifications();
}
async function markAllNotificationsRead(){
 const {error}=await DB().from('neverending_notifications').update({read_at:new Date().toISOString()}).eq('user_id',user.id).is('read_at',null);
 if(error){msg('#ne-notification-status','Could not mark notifications read: '+error.message);return}msg('#ne-notification-status','All notifications marked as read.');await loadNotifications();
}
async function loadInvitations(){
 const host=$('#ne-invitation-list');if(!host||!user)return;
 const {data:incoming,error}=await DB().from('neverending_members').select('project_id,user_id,role,invited_by,joined_at,invitation_status').eq('user_id',user.id).eq('invitation_status','pending');
 if(error){host.textContent='Could not load invitations: '+error.message;return}
 const {data:owned}=await DB().from('neverending_projects').select('id,title,owner_id').eq('owner_id',user.id);
 const ownedIds=(owned||[]).map(p=>p.id);
 const {data:outgoing,outError}=ownedIds.length?await DB().from('neverending_members').select('project_id,user_id,role,invitation_status').in('project_id',ownedIds).eq('invitation_status','pending'):{data:[],error:null};
 const allIds=[...new Set([...(incoming||[]).map(x=>x.project_id),...(outgoing||[]).map(x=>x.project_id)])];
 const allUserIds=[...new Set([...(incoming||[]).map(x=>x.invited_by),...(outgoing||[]).map(x=>x.user_id)].filter(Boolean))];
 const [projectsResult,profilesResult]=await Promise.all([
 allIds.length?DB().from('neverending_projects').select('id,title,owner_id').in('id',allIds):Promise.resolve({data:[]}),
 allUserIds.length?DB().from('podcasting_profiles').select('id,display_name,username').in('id',allUserIds):Promise.resolve({data:[]})
 ]);
 const projectMap=new Map((projectsResult.data||[]).map(x=>[x.id,x])),profileMap=new Map((profilesResult.data||[]).map(x=>[x.id,x.display_name||x.username||'Podcasting creator']));
 let out='';
 for(const row of incoming||[]){const p=projectMap.get(row.project_id);out+='<article class="ne-invitation-card"><div><span class="cr-pill">INVITATION · PENDING</span><h3>'+esc(p?.title||'Crowtinuous project')+'</h3><p>Invited by '+esc(profileMap.get(row.invited_by)||'Project owner')+'</p></div><div class="ne-invitation-actions"><button type="button" data-ne-invitation="accepted" data-project="'+row.project_id+'">Accept</button><button type="button" data-ne-invitation="declined" data-project="'+row.project_id+'">Decline</button></div></article>'}
 for(const row of outgoing||[]){const p=projectMap.get(row.project_id);out+='<article class="ne-invitation-card"><div><span class="cr-pill">SENT · AWAITING RESPONSE</span><h3>'+esc(p?.title||'Crowtinuous project')+'</h3><p>Invitation sent to '+esc(profileMap.get(row.user_id)||'Podcasting creator')+'</p></div><button type="button" data-ne-cancel-invitation data-project="'+row.project_id+'" data-user="'+row.user_id+'">Cancel invitation</button></article>'}
 host.innerHTML=out||'<p class="ne-muted">No pending creator invitations. When someone invites you, it will appear here.</p>';
}
async function respondInvitation(projectId,decision){
 const status=$('#ne-invitation-status');status.textContent='Updating invitation…';
 const {error}=await DB().rpc('neverending_respond_invitation',{p_project_id:projectId,p_decision:decision});
 if(error){status.textContent='Could not update invitation: '+fail('Respond to invitation',error);return}
 status.textContent=decision==='accepted'?'Invitation accepted. You are now part of the project team.':'Invitation declined.';
 await loadInvitations();await refresh();
}
async function cancelInvitation(projectId,userId){
 const {error}=await DB().from('neverending_members').delete().eq('project_id',projectId).eq('user_id',userId).eq('invitation_status','pending');
 msg('#ne-invitation-status',error?'Could not cancel invitation: '+fail('Cancel invitation',error):'Invitation cancelled.');
 await loadInvitations();
}
async function claim(){
 const p=active();if(!p)return;
 const {data,error}=await DB().from('neverending_turns').select('id').eq('project_id',p.id).eq('status','available').order('turn_number').limit(1).maybeSingle();
 if(error||!data){msg('#ne-turn-status',error?fail('Find turn',error):'No available turn.');return}
 const {error:ce}=await DB().rpc('neverending_claim_turn',{p_turn_id:data.id});
 if(ce){msg('#ne-turn-status','Could not claim turn: '+fail('Claim turn',ce));return}
 await loadLedger();
}
async function start(){
 if(!currentTurn){setStatus('Claim a turn before recording.');return}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){setStatus('This browser does not support microphone recording.');return}
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const type=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  recorder=new MediaRecorder(stream,type?{mimeType:type}:undefined);chunks=[];blob=null;elapsed=0;
  $('#ne-preview').hidden=true;$('#ne-download').disabled=true;$('#ne-upload').disabled=true;
  recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
  recorder.onstop=()=>{blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=URL.createObjectURL(blob);$('#ne-preview').src=blobUrl;$('#ne-preview').hidden=false;$('#ne-download').disabled=false;$('#ne-upload').disabled=false;setStatus('Recording ready. Preview it, then submit to the shared project.');cleanup();resetButtons();updateClock()};
  recorder.start(1000);started=Date.now();tick=setInterval(updateClock,250);
  $('#ne-start').disabled=true;$('#ne-pause').disabled=false;$('#ne-stop').disabled=false;setStatus('Recording in progress',true);
 }catch(e){cleanup();resetButtons();setStatus(e.name==='NotAllowedError'?'Microphone permission was denied.':e.message)}
}
function stop(){if(recorder&&recorder.state==='recording')elapsed+=Date.now()-started;if(recorder&&recorder.state!=='inactive')recorder.stop()}
function download(){
 if(!blob)return;const a=document.createElement('a'),p=active(),name=(p?.title||'neverending').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 a.href=blobUrl;a.download=(name||'neverending')+'-segment-'+Date.now()+'.webm';document.body.appendChild(a);a.click();a.remove();
}
async function submit(){
 const p=active();if(!p||!currentTurn||!blob||!user)return;
 if(window.CRLegal&&!(await window.CRLegal.requireAcceptance('crowtinuous','crowtinuous_contribution:'+p.id)))return;
 const btn=$('#ne-upload');btn.disabled=true;setStatus('Uploading original audio securely…');
 const ext=blob.type.includes('ogg')?'ogg':blob.type.includes('mp4')?'m4a':'webm';
 const path=p.id+'/'+user.id+'/'+crypto.randomUUID()+'.'+ext;
 const {error:up}=await DB().storage.from(BUCKET).upload(path,blob,{contentType:blob.type||'audio/webm',upsert:false});
 if(up){btn.disabled=false;setStatus('Upload failed: '+fail('Audio upload',up));return}
 const {data:existing,error:ee}=await DB().from('neverending_segments').select('id,segment_number,status').eq('turn_id',currentTurn.id).maybeSingle();
 if(ee){btn.disabled=false;setStatus('Audio uploaded, but existing contribution lookup failed: '+fail('Contribution lookup',ee));return}
 const duration=Math.round(elapsed/1000),payload={title:$('#ne-segment-title').value.trim()||'Voice contribution',audio_path:path,mime_type:blob.type,duration_seconds:duration,handoff_note:$('#ne-segment-note').value.trim(),status:'submitted'};
 let saveError=null;
 if(existing){
  if(existing.status!=='changes_requested'){btn.disabled=false;setStatus('This turn already has a submission awaiting review.');return}
  const {error}=await DB().from('neverending_segments').update(payload).eq('id',existing.id);saveError=error;
 }else{
  const {data:last,error:le}=await DB().from('neverending_segments').select('segment_number').eq('project_id',p.id).order('segment_number',{ascending:false}).limit(1).maybeSingle();
  if(le){btn.disabled=false;setStatus('Could not determine contribution order: '+fail('Segment order',le));return}
  const {error}=await DB().from('neverending_segments').insert({...payload,project_id:p.id,turn_id:currentTurn.id,creator_id:user.id,segment_number:(last?.segment_number||0)+1});
  saveError=error;
 }
 if(saveError){btn.disabled=false;setStatus('Audio uploaded, but submission failed: '+fail('Submit segment',saveError)+' — the original file remains stored privately.');return}
 await DB().from('neverending_activity').insert({project_id:p.id,actor_id:user.id,event_type:'segment_submitted',details:{turn_id:currentTurn.id,audio_path:path}});
 blob=null;currentTurn=null;$('#ne-upload').disabled=true;await refresh();setStatus('Contribution submitted for review. Your original audio is stored privately.');
}
async function manageTeamMember(projectId,userId,action,role){
 const {error}=await DB().rpc('neverending_manage_member',{p_project_id:projectId,p_user_id:userId,p_action:action,p_role:role||null});
 if(error){alert('Team update failed: '+fail('Manage team member',error));return}
 await loadLedger();
}
async function review(ev){
 const b=ev.target.closest('[data-ne-review]');if(!b)return;
 const decision=b.dataset.neReview,note=decision==='changes_requested'?prompt('What should the creator revise?')||'Please revise this contribution.':decision==='rejected'?'Contribution not approved.':null;
 b.disabled=true;
 const {error}=await DB().rpc('neverending_review_segment',{p_segment_id:b.dataset.id,p_decision:decision,p_note:note});
 if(error){b.disabled=false;alert('Review failed: '+fail('Review segment',error));return}
 await refresh();
 if(decision==='approved'){
  const status=$('#ne-project-status');
  if(status)status.textContent='Contribution approved. Adding it to the selected Crowtinuous episode…';
  try{await assembleNext()}
  catch(err){if(status)status.textContent='Contribution approved and queued for the selected episode, but automatic assembly needs attention: '+fail('Auto-assemble episode',err)}
 }
}

let networkProfiles=[],networkProjects=[];
function renderCreatorInviteOptions(){
 const select=$('#ne-invite-user'),button=$('#ne-invite-button');
 if(!select)return;
 const current=select.value;
 const eligible=networkProfiles.filter(p=>p.id!==user?.id);
 select.innerHTML='<option value="">Choose an active creator…</option>'+eligible.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.display_name||p.username||'Podcasting creator')+(p.username?' · @'+esc(p.username):'')+'</option>').join('');
 if(current&&eligible.some(p=>p.id===current))select.value=current;
 if(!eligible.length)select.innerHTML='<option value="">No active creators found</option>';
 if(button)button.disabled=!select.value;
}
function renderNetwork(){
 const cq=($('#ne-creator-search')?.value||'').toLowerCase().trim(),pq=($('#ne-project-search')?.value||'').toLowerCase().trim();
 const creators=$('#ne-creators'),stories=$('#ne-public-projects');
 if(creators)creators.innerHTML=networkProfiles.filter(p=>[p.display_name,p.username,p.bio].join(' ').toLowerCase().includes(cq)).map(p=>'<article class="ne-network-card"><div class="ne-network-avatar">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':'<span>'+esc((p.display_name||p.username||'C').slice(0,1).toUpperCase())+'</span>')+'</div><div class="ne-network-copy"><b><a href="./profile/?id='+encodeURIComponent(p.id)+'">'+esc(p.display_name||p.username||'Podcasting creator')+'</a></b><small>@'+esc(p.username||'creator')+' · '+(networkCredits[p.id]||0)+' published contribution(s)</small><p>'+esc(p.bio||'No creator bio yet.')+'</p>'+(p.id===user?.id?'':networkPublicIds.has(p.id)?'<button type="button" class="ne-follow-btn" data-ne-follow="'+p.id+'">'+(networkFollowIds.has(p.id)?'Following · Unfollow':'＋ Follow creator')+'</button>':'<small class="ne-follow-private">Follow is available when this creator has a public community profile.</small>')+'<button type="button" data-ne-network-invite="'+p.id+'">Invite to selected project</button></div></article>').join('')||'<p class="ne-muted">No creators match that search.</p>';
 if(stories)stories.innerHTML=networkProjects.filter(p=>[p.title,p.premise,p.genre].join(' ').toLowerCase().includes(pq)).map(p=>'<article class="ne-public-story"><span class="cr-pill">'+esc(p.genre)+'</span><b>'+esc(p.title)+'</b><p>'+esc(p.premise)+'</p><small>'+esc(p.status)+' · '+(p.segment_count||0)+' published contribution(s)</small></article>').join('')||'<p class="ne-muted">No public collaborations match that search yet.</p>';
}

async function loadCredits(){
 const host=$('#ne-my-credits'),stats=$('#ne-credit-stats');if(!host)return;
 if(!user){host.innerHTML='<p class="ne-muted">Sign in to view your creator credits.</p>';return}
 const {data,error}=await DB().rpc('neverending_my_creator_credits');
 if(error){host.innerHTML='<p class="ne-muted">Creator credits could not be loaded: '+esc(error.message)+'</p>';return}
 const result=data||{},items=result.contributions||[];
 if(stats)stats.innerHTML='<div><b>'+Number(result.total_contributions||0)+'</b><span>Published contributions</span></div><div><b>'+Math.round((result.total_seconds||0)/60)+'</b><span>Minutes contributed</span></div><div><b>'+Number(result.projects||0)+'</b><span>Stories joined</span></div>';
 host.innerHTML=items.length?items.map(item=>'<article class="ne-credit-item"><div class="ne-credit-number">#'+String(item.segment_number).padStart(2,'0')+'</div><div><b>'+esc(item.segment_title)+'</b><p>'+esc(item.project_title)+' · '+Math.round(item.duration_seconds||0)+' sec</p><small>Published contribution · '+new Date(item.created_at).toLocaleDateString()+'</small></div></article>').join(''):'<p class="ne-muted">Your published contributions will appear here. Approved recordings receive permanent credits after they are assembled into the official episode.</p>';
}
async function loadNetwork(){
 const select=$('#ne-invite-user');
 if(select)select.innerHTML='<option value="">Loading active creators…</option>';
 const profiles=await DB().from('podcasting_member_directory').select('user_id,display_name,username,avatar_url,bio').eq('membership_type','Creator').order('display_name').limit(100);
 if(profiles.error){
  networkProfiles=[];renderCreatorInviteOptions();
  if(select)select.innerHTML='<option value="">Creator list unavailable — '+esc(profiles.error.message)+'</option>';
  if($('#ne-invite-button'))$('#ne-invite-button').disabled=true;
  msg('#ne-creators','Creator directory unavailable: '+profiles.error.message);
  return;
 }
 networkProfiles=(profiles.data||[]).map(p=>({...p,id:p.user_id}));
 renderCreatorInviteOptions();
 const stories=await DB().from('neverending_projects').select('id,title,premise,genre,status,segment_count,owner_id').eq('visibility','public').in('status',['active','completed']).order('updated_at',{ascending:false}).limit(50);
 if(stories.error){
  networkProjects=[];
  msg('#ne-public-projects','Public collaborations unavailable: '+stories.error.message);
 }else networkProjects=stories.data||[];
 const ids=networkProfiles.map(p=>p.id);
 const [publicProfiles,following]=await Promise.all([
  ids.length?DB().from('community_profiles').select('id').in('id',ids).eq('is_public',true):Promise.resolve({data:[]}),
  DB().from('community_follows').select('followed_id').eq('follower_id',user.id)
 ]);
 networkPublicIds=new Set((publicProfiles.data||[]).map(p=>p.id));
 networkFollowIds=new Set((following.data||[]).map(f=>f.followed_id));
 renderNetwork();renderCreatorInviteOptions();
}
let messagePeer=null,messageRows=[];
function renderCommunityInbox(){
 const peer=$('#ne-message-peer'),thread=$('#ne-message-thread'),composer=$('#ne-message-form');
 if(peer){peer.innerHTML='<option value="">Choose a creator…</option>'+networkProfiles.filter(p=>p.id!==user?.id&&networkPublicIds.has(p.id)).map(p=>'<option value="'+p.id+'" '+(messagePeer===p.id?'selected':'')+'>'+esc(p.display_name||p.username||'Creator')+'</option>').join('')}
 if(thread){thread.innerHTML=messageRows.map(m=>'<article class="ne-dm-bubble '+(m.sender_id===user.id?'mine':'theirs')+'"><p>'+esc(m.body)+'</p><small>'+(m.sender_id===user.id?'You':esc(networkProfiles.find(p=>p.id===m.sender_id)?.display_name||'Creator'))+' · '+new Date(m.created_at).toLocaleString()+'</small></article>').join('')||'<p class="ne-muted">Choose a creator to open a private conversation. Messages are visible only to their sender and recipient.</p>';thread.scrollTop=thread.scrollHeight}
 if(composer)composer.hidden=!messagePeer;
}
async function loadCommunityInbox(peerId){
 const host=$('#ne-message-thread');if(!host)return;
 if(!user){host.innerHTML='<p class="ne-muted">Sign in to use creator messages.</p>';return}
 if(!peerId){messagePeer=null;messageRows=[];renderCommunityInbox();return}
 if(!networkPublicIds.has(peerId)){host.innerHTML='<p class="ne-muted">Messaging is available for creators with public community profiles.</p>';return}
 messagePeer=peerId;renderCommunityInbox();
 const {data,error}=await DB().from('community_messages').select('id,sender_id,recipient_id,body,read_at,created_at').or('and(sender_id.eq.'+user.id+',recipient_id.eq.'+peerId+'),and(sender_id.eq.'+peerId+',recipient_id.eq.'+user.id+')').order('created_at',{ascending:true}).limit(100);
 if(error){host.innerHTML='<p class="ne-muted">Conversation could not be loaded: '+esc(error.message)+'</p>';return}
 messageRows=data||[];
 const unread=messageRows.filter(m=>m.recipient_id===user.id&&!m.read_at).map(m=>m.id);
 if(unread.length){await DB().from('community_messages').update({read_at:new Date().toISOString()}).in('id',unread).eq('recipient_id',user.id);messageRows=messageRows.map(m=>unread.includes(m.id)?{...m,read_at:new Date().toISOString()}:m)}
 renderCommunityInbox();
}
async function sendCommunityMessage(event){
 event.preventDefault();const body=$('#ne-message-body'),send=$('#ne-message-send'),value=(body?.value||'').trim();
 if(!value||!messagePeer||!user)return;
 send.disabled=true;
 const {error}=await DB().from('community_messages').insert({sender_id:user.id,recipient_id:messagePeer,body:value});
 if(error){msg('#ne-message-status','Message not sent: '+error.message);send.disabled=false;return}
 body.value='';msg('#ne-message-status','Message sent.');await loadCommunityInbox(messagePeer);send.disabled=false;
}

let groupRoomId='',groupRoomRows=[],groupMessageRows=[],groupRoomChannel=null,groupProjectMemberIds=new Set();
function renderGroupRooms(){
 const pick=$('#ne-group-room-select'),thread=$('#ne-group-thread'),form=$('#ne-group-message-form'),participants=$('#ne-group-create-form select[name=participants]'),projectPick=$('#ne-group-project');
 if(projectPick){const prior=projectPick.value;projectPick.innerHTML='<option value="">Standalone group room</option>'+projects.map(p=>'<option value="'+p.id+'">'+esc(p.title||'Untitled project')+'</option>').join('');projectPick.value=projects.some(p=>p.id===prior)?prior:''}
 if(participants){const selected=Array.from(participants.selectedOptions).map(o=>o.value);participants.innerHTML=networkProfiles.filter(p=>p.id!==user?.id&&networkPublicIds.has(p.id)&&(!projectPick?.value||groupProjectMemberIds.has(p.id))).map(p=>'<option value="'+p.id+'">'+esc(p.display_name||p.username||'Creator')+'</option>').join('');Array.from(participants.options).forEach(o=>o.selected=selected.includes(o.value))}
 if(pick)pick.innerHTML='<option value="">Choose a collaboration room…</option>'+groupRoomRows.filter(x=>x.status==='active').map(x=>'<option value="'+x.id+'" '+(groupRoomId===x.id?'selected':'')+'>'+esc(x.title||'Untitled room')+(x.project_id?' · '+esc(projects.find(p=>p.id===x.project_id)?.title||'Linked project'):'')+'</option>').join('')+groupRoomRows.filter(x=>x.status==='invited').map(x=>'<option value="'+x.id+'" disabled>'+esc(x.title||'Untitled room')+' · invitation pending</option>').join('');
 if(thread){thread.innerHTML=groupMessageRows.map(m=>{const announcement=m.body.startsWith('[ANNOUNCEMENT] '),body=announcement?m.body.slice(15):m.body;return '<article class="ne-room-message '+(m.sender_id===user.id?'mine':'')+(announcement?' is-announcement':'')+'"><div class="ne-room-message-meta"><b>'+esc(networkProfiles.find(p=>p.id===m.sender_id)?.display_name||'Creator')+'</b><small>'+new Date(m.created_at).toLocaleString()+'</small></div>'+(announcement?'<span class="cr-pill">TEAM ANNOUNCEMENT</span>':'')+'<p>'+esc(body)+'</p></article>'}).join('')||'<p class="ne-muted">Select an active room to read the team conversation.</p>';thread.scrollTop=thread.scrollHeight}
 if(form)form.hidden=!groupRoomId;
 const inviteHost=$('#ne-group-invitations');
 if(inviteHost)inviteHost.innerHTML=groupRoomRows.filter(x=>x.status==='invited').map(x=>'<article class="ne-room-invite"><div><b>'+esc(x.title||'Collaboration room')+'</b><small>Invited by '+esc(networkProfiles.find(p=>p.id===x.created_by)?.display_name||'a creator')+'</small></div><button type="button" class="cr-btn" data-ne-room-accept="'+x.id+'">Accept invitation</button></article>').join('')||'<p class="ne-muted">No pending room invitations.</p>';
}
async function loadGroupRooms(roomId=groupRoomId){
 const thread=$('#ne-group-thread');if(!thread)return;
 if(!user){thread.innerHTML='<p class="ne-muted">Sign in to use group collaboration rooms.</p>';return}
 const {data:members,error}=await DB().from('cr_creator_conversation_members_15').select('conversation_id,user_id,role,status').eq('user_id',user.id).in('status',['active','invited']);
 if(error){thread.innerHTML='<p class="ne-muted">Room access could not be loaded: '+esc(error.message)+'</p>';return}
 const ids=(members||[]).map(m=>m.conversation_id);
 if(!ids.length){groupRoomRows=[];groupRoomId='';groupMessageRows=[];renderGroupRooms();await loadGroupRoomFiles('');await loadGroupRoomDocs('');await loadGroupRoomTasks('');return}
 const {data:conversations,error:ce}=await DB().from('cr_creator_conversations_15').select('id,title,created_by,created_at,conversation_type,project_id').in('id',ids).eq('conversation_type','group').order('updated_at',{ascending:false});
 if(ce){thread.innerHTML='<p class="ne-muted">Rooms could not be loaded: '+esc(ce.message)+'</p>';return}
 const memberMap=new Map((members||[]).map(m=>[m.conversation_id,m]));
 groupRoomRows=(conversations||[]).map(c=>({...c,status:memberMap.get(c.id)?.status,role:memberMap.get(c.id)?.role}));
 if(!groupRoomRows.some(x=>x.id===roomId&&x.status==='active'))roomId=groupRoomRows.find(x=>x.status==='active')?.id||'';
 groupRoomId=roomId;
 if(!roomId){groupMessageRows=[];renderGroupRooms();await loadGroupRoomFiles('');
 await loadGroupRoomDocs('');await loadGroupRoomTasks('');return}
 const {data:messages,error:me}=await DB().from('cr_creator_messages_15').select('id,conversation_id,sender_id,body,created_at').eq('conversation_id',roomId).order('created_at',{ascending:true}).limit(150);
 if(me){thread.innerHTML='<p class="ne-muted">Room messages could not be loaded: '+esc(me.message)+'</p>';return}
 groupMessageRows=messages||[];renderGroupRooms();
 await loadGroupRoomFiles(roomId);
 await loadGroupRoomDocs(roomId);
 await loadGroupRoomTasks(roomId);
 if(groupRoomChannel)DB().removeChannel(groupRoomChannel);
 groupRoomChannel=DB().channel('crowtinuos-group-room-'+roomId).on('postgres_changes',{event:'INSERT',schema:'public',table:'cr_creator_messages_15',filter:'conversation_id=eq.'+roomId},payload=>{if(payload.new?.conversation_id===groupRoomId)loadGroupRooms(groupRoomId)}).subscribe();
 const activeMember=members.find(m=>m.conversation_id===roomId);
 if(activeMember)await DB().from('cr_creator_conversation_members_15').update({last_read_at:new Date().toISOString()}).eq('conversation_id',roomId).eq('user_id',user.id);
}



async function loadGroupRoomDocs(roomId=groupRoomId){
 const host=$('#ne-group-documents'),form=$('#ne-group-doc-form'),status=$('#ne-group-doc-status');
 if(!host)return;
 const room=groupRoomRows.find(r=>r.id===roomId&&r.status==='active');
 if(!room||!room.project_id){host.innerHTML='<p class="ne-muted">Shared scripts and documents are available in project-linked rooms.</p>';if(form)form.hidden=true;return}
 host.innerHTML='<p class="ne-muted">Loading project scripts and production documents…</p>';
 const projectId=room.project_id;
 const [docsResult,scenesResult,projectResult,memberResult]=await Promise.all([
  DB().from('neverending_story_documents').select('id,doc_type,title,content,created_by,updated_at').eq('project_id',projectId).order('updated_at',{ascending:false}).limit(100),
  DB().from('crowtinuos_scenes').select('id,sequence_no,title,script_text,director_notes,updated_at').eq('project_id',projectId).order('sequence_no'),
  DB().from('neverending_projects').select('owner_id').eq('id',projectId).maybeSingle(),
  DB().from('neverending_members').select('role').eq('project_id',projectId).eq('user_id',user.id).eq('invitation_status','accepted').maybeSingle()
 ]);
 if(docsResult.error){host.innerHTML='<p class="ne-muted">Project documents could not be loaded: '+esc(docsResult.error.message)+'</p>';if(form)form.hidden=true;return}
 const docs=docsResult.data||[],scenes=scenesResult.error?[]:(scenesResult.data||[]);
 const role=memberResult.data?.role||'';
 const canEdit=projectResult.data?.owner_id===user.id||['editor','story_director'].includes(role);
 if(form)form.hidden=!canEdit;
 const cards=docs.map(d=>'<article class="ne-room-doc"><div class="ne-room-doc-meta"><span class="cr-pill">'+esc(d.doc_type.replaceAll('_',' '))+'</span><small>Updated '+new Date(d.updated_at).toLocaleString()+'</small></div><b>'+esc(d.title)+'</b><p>'+esc(d.content)+'</p></article>');
 for(const scene of scenes.filter(s=>String(s.script_text||'').trim()||String(s.director_notes||'').trim())){
  cards.push('<article class="ne-room-doc ne-room-script"><div class="ne-room-doc-meta"><span class="cr-pill">SCENE '+scene.sequence_no+' SCRIPT</span><small>Updated '+new Date(scene.updated_at).toLocaleString()+'</small></div><b>'+esc(scene.title)+'</b>'+(scene.script_text?'<h5>Recording script</h5><pre>'+esc(scene.script_text)+'</pre>':'')+(scene.director_notes?'<h5>Director notes</h5><p>'+esc(scene.director_notes)+'</p>':'')+'</article>');
 }
 host.innerHTML=cards.join('')||'<p class="ne-muted">No shared scripts or production documents yet. Editors can add the first document below.</p>';
 if(status)status.textContent=canEdit?'You have project editor access. New entries are saved to the shared Story Bible.':'Read-only access · ask the project owner or an editor to add or revise documents.';
}
async function createGroupRoomDoc(event){
 event.preventDefault();
 const form=event.currentTarget,fd=new FormData(form),status=$('#ne-group-doc-status'),button=form.querySelector('button[type=submit]'),room=groupRoomRows.find(r=>r.id===groupRoomId&&r.status==='active');
 if(!user||!room?.project_id){status.textContent='Choose an active project-linked room first.';return}
 const title=String(fd.get('title')||'').trim(),content=String(fd.get('content')||'').trim();
 if(!title||!content){status.textContent='Add both a title and document content.';return}
 button.disabled=true;status.textContent='Saving to the shared project Story Bible…';
 const {error}=await DB().from('neverending_story_documents').insert({project_id:room.project_id,doc_type:fd.get('doc_type'),title,content,created_by:user.id});
 if(error){status.textContent='Could not save document: '+error.message;button.disabled=false;return}
 form.reset();status.textContent='Document saved. Project collaborators with accepted access can read it.';
 await loadGroupRoomDocs(groupRoomId);button.disabled=false;
}


async function loadGroupRoomTasks(roomId=groupRoomId){
 const host=$('#ne-group-tasks'),form=$('#ne-group-task-form'),assignee=$('#ne-group-task-assignee');
 if(!host)return;
 const room=groupRoomRows.find(r=>r.id===roomId&&r.status==='active');
 if(!room||!room.project_id){host.innerHTML='<p class="ne-muted">Assignments and deadlines are available in project-linked rooms.</p>';if(form)form.hidden=true;return}
 host.innerHTML='<p class="ne-muted">Loading production assignments…</p>';
 const [tasksResult,membersResult,ownerResult]=await Promise.all([
  DB().from('crowtinuos_scenes').select('id,sequence_no,title,synopsis,status,assigned_to,due_at,created_by,updated_at').eq('project_id',room.project_id).order('due_at',{ascending:true,nullsFirst:false}).order('sequence_no'),
  DB().from('neverending_members').select('user_id,role').eq('project_id',room.project_id).eq('invitation_status','accepted'),
  DB().from('neverending_projects').select('owner_id').eq('id',room.project_id).maybeSingle()
 ]);
 if(tasksResult.error){host.innerHTML='<p class="ne-muted">Assignments could not be loaded: '+esc(tasksResult.error.message)+'</p>';if(form)form.hidden=true;return}
 const members=membersResult.data||[];if(ownerResult.data?.owner_id&&!members.some(m=>m.user_id===ownerResult.data.owner_id))members.unshift({user_id:ownerResult.data.owner_id,role:'owner'});const memberIds=new Set(members.map(m=>m.user_id));
 if(assignee){const prior=assignee.value;assignee.innerHTML='<option value="">Unassigned</option>'+members.map(m=>'<option value="'+m.user_id+'">'+esc(networkProfiles.find(p=>p.id===m.user_id)?.display_name||networkProfiles.find(p=>p.id===m.user_id)?.username||'Project creator')+'</option>').join('');assignee.value=memberIds.has(prior)?prior:''}
 if(form)form.hidden=false;
 const rows=tasksResult.data||[];
 host.innerHTML=rows.map(t=>'<article class="ne-room-task"><div class="ne-room-task-main"><div><b>'+esc(t.title)+'</b><p>'+esc(t.synopsis||'No task details added.')+'</p></div><span class="cr-pill">'+esc(String(t.status||'idea').replaceAll('_',' ').toUpperCase())+'</span></div><div class="ne-room-task-meta"><span>Assigned: '+esc(networkProfiles.find(p=>p.id===t.assigned_to)?.display_name||networkProfiles.find(p=>p.id===t.assigned_to)?.username||(t.assigned_to?'Project member':'Unassigned'))+'</span><span class="'+(t.due_at&&new Date(t.due_at)<new Date()&&t.status!=='approved'?'is-overdue':'')+'">Due: '+(t.due_at?new Date(t.due_at).toLocaleString():'No deadline')+'</span></div><div class="ne-room-task-controls"><label>Status<select data-ne-task-status="'+t.id+'"><option value="idea" '+(t.status==='idea'?'selected':'')+'>Idea / To do</option><option value="drafting" '+(t.status==='drafting'?'selected':'')+'>In progress</option><option value="ready_to_record" '+(t.status==='ready_to_record'?'selected':'')+'>Ready</option><option value="recorded" '+(t.status==='recorded'?'selected':'')+'>Recorded</option><option value="approved" '+(t.status==='approved'?'selected':'')+'>Complete / approved</option></select></label><button type="button" class="cr-btn alt" data-ne-task-save="'+t.id+'">Update status</button></div></article>').join('')||'<p class="ne-muted">No production assignments yet. Create the first task for this team.</p>';
}
async function createGroupRoomTask(event){
 event.preventDefault();const form=event.currentTarget,fd=new FormData(form),status=$('#ne-group-task-status'),button=form.querySelector('button[type=submit]'),room=groupRoomRows.find(r=>r.id===groupRoomId&&r.status==='active');
 if(!user||!room?.project_id){status.textContent='Choose an active project-linked room first.';return}
 const title=String(fd.get('title')||'').trim(),synopsis=String(fd.get('description')||'').trim(),assignee=String(fd.get('assigned_to')||'')||null,due=String(fd.get('due_at')||'');
 if(!title){status.textContent='Add a task title.';return}
 button.disabled=true;status.textContent='Creating production assignment…';
 const {data:lastRows}=await DB().from('crowtinuos_scenes').select('sequence_no').eq('project_id',room.project_id).order('sequence_no',{ascending:false}).limit(1);const nextSequence=(lastRows?.[0]?.sequence_no||0)+1;
 const {error}=await DB().from('crowtinuos_scenes').insert({project_id:room.project_id,sequence_no:nextSequence,title,synopsis,status:'idea',assigned_to:assignee,due_at:due?new Date(due).toISOString():null,created_by:user.id,updated_by:user.id});
 if(error){status.textContent='Task could not be created: '+error.message;button.disabled=false;return}
 form.reset();status.textContent='Production assignment created.';await loadGroupRoomTasks(groupRoomId);button.disabled=false;
}
async function updateGroupRoomTaskStatus(id,value){
 const {error}=await DB().from('crowtinuos_scenes').update({status:value,updated_by:user.id}).eq('id',id);
 if(error){msg('#ne-group-task-status','Task status could not be updated: '+error.message);return}
 msg('#ne-group-task-status','Task status updated.');await loadGroupRoomTasks(groupRoomId);
}

async function loadGroupRoomFiles(roomId=groupRoomId){
 const host=$('#ne-group-files'),form=$('#ne-group-file-form'),status=$('#ne-group-file-status');
 if(!host)return;
 const room=groupRoomRows.find(r=>r.id===roomId&&r.status==='active');
 if(!room||!room.project_id){host.innerHTML='<p class="ne-muted">Shared audio files are available in project-linked rooms. Link this room to a Crowtinuous project to use its private project storage.</p>';if(form)form.hidden=true;return}
 if(form)form.hidden=false;
 host.innerHTML='<p class="ne-muted">Loading shared production audio…</p>';
 const root=room.project_id;
 const {data:folders,error}=await DB().storage.from('neverending-audio').list(root,{limit:100});
 if(error){host.innerHTML='<p class="ne-muted">Shared files could not be listed: '+esc(error.message)+'</p>';return}
 const entries=[];
 for(const folder of (folders||[]).filter(x=>!x.id)){
  const {data:files,error:fileError}=await DB().storage.from('neverending-audio').list(root+'/'+folder.name,{limit:100,sortBy:{column:'created_at',order:'desc'}});
  if(fileError)continue;
  for(const file of (files||[]).filter(x=>x.id)){
   const path=root+'/'+folder.name+'/'+file.name;
   const {data:signed}=await DB().storage.from('neverending-audio').createSignedUrl(path,300);
   if(signed?.signedUrl)entries.push({name:file.name,path,url:signed.signedUrl,owner:folder.name,created:file.created_at||file.updated_at||''});
  }
 }
 entries.sort((a,b)=>String(b.created).localeCompare(String(a.created)));
 host.innerHTML=entries.map(f=>'<article class="ne-room-file"><div><b>'+esc(f.name.replace(/^\d+-/,'').replace(/^[0-9a-f-]{36}-/i,''))+'</b><small>Uploaded by '+esc(networkProfiles.find(p=>p.id===f.owner)?.display_name||'Project creator')+(f.created?' · '+new Date(f.created).toLocaleString():'')+'</small></div><a class="cr-btn alt" href="'+esc(f.url)+'" target="_blank" rel="noopener">Listen / download</a></article>').join('')||'<p class="ne-muted">No shared production audio yet. Upload a rehearsal, voice take or approved audio reference for the team.</p>';
 if(status)status.textContent='';
}
async function uploadGroupRoomFile(event){
 event.preventDefault();
 const form=event.currentTarget,fileInput=form.querySelector('input[type=file]'),file=fileInput?.files?.[0],status=$('#ne-group-file-status'),button=form.querySelector('button[type=submit]'),room=groupRoomRows.find(r=>r.id===groupRoomId&&r.status==='active');
 if(!user||!room?.project_id){if(status)status.textContent='Choose an active project-linked room first.';return}
 if(!file){if(status)status.textContent='Choose an audio file to upload.';return}
 if(!file.type.startsWith('audio/')){status.textContent='Only audio files can be shared here.';return}
 if(file.size>200*1024*1024){status.textContent='Files must be 200 MB or smaller.';return}
 const safe=file.name.normalize('NFKC').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(-100)||'production-audio';
 const path=room.project_id+'/'+user.id+'/'+Date.now()+'-'+safe;
 button.disabled=true;status.textContent='Uploading privately to the project audio library…';
 const {error}=await DB().storage.from('neverending-audio').upload(path,file,{contentType:file.type,upsert:false});
 if(error){status.textContent='Upload failed: '+error.message;button.disabled=false;return}
 fileInput.value='';status.textContent='Audio uploaded. Project teammates with access can now open it.';
 await loadGroupRoomFiles(groupRoomId);button.disabled=false;
}

async function loadGroupProjectInviteOptions(){
 const projectId=$('#ne-group-project')?.value||'';
 if(!projectId){groupProjectMemberIds=new Set(networkProfiles.filter(p=>p.id!==user?.id&&networkPublicIds.has(p.id)).map(p=>p.id));renderGroupRooms();return}
 const project=projects.find(p=>p.id===projectId);if(!project){groupProjectMemberIds=new Set();renderGroupRooms();return}
 const {data,error}=await DB().from('neverending_members').select('user_id').eq('project_id',projectId).eq('invitation_status','accepted');
 if(error){groupProjectMemberIds=new Set();msg('#ne-group-create-status','Could not load project team: '+error.message);renderGroupRooms();return}
 groupProjectMemberIds=new Set([project.owner_id,...(data||[]).map(m=>m.user_id)].filter(Boolean));renderGroupRooms();
}

async function createGroupRoom(event){
 event.preventDefault();const form=event.currentTarget,fd=new FormData(form),title=String(fd.get('title')||'').trim(),selected=Array.from(form.elements.participants.selectedOptions).map(o=>o.value).filter(Boolean),status=$('#ne-group-create-status'),button=form.querySelector('button[type=submit]');
 if(!user||!title){status.textContent='Sign in and give the room a title.';return}
 if(title.length>100){status.textContent='Room titles must be 100 characters or fewer.';return}
 button.disabled=true;status.textContent='Creating your private room…';
 const projectId=String(fd.get('project_id')||'')||null;const inviteIds=[...new Set(selected.filter(id=>id!==user.id))];if(projectId){const allowed=new Set(groupProjectMemberIds);if(inviteIds.some(id=>!allowed.has(id))){status.textContent='Every invited creator must already be an accepted member of the selected project.';button.disabled=false;return}}
 const {data:room,error}=await DB().from('cr_creator_conversations_15').insert({conversation_type:'group',title,project_id:projectId,created_by:user.id}).select('id').single();
 if(error){status.textContent='Room could not be created: '+error.message;button.disabled=false;return}
 const owner=await DB().from('cr_creator_conversation_members_15').insert({conversation_id:room.id,user_id:user.id,role:'owner',status:'active'});
 if(owner.error){status.textContent='Room created, but owner access could not be initialized: '+owner.error.message;button.disabled=false;return}
 if(inviteIds.length){const invited=await DB().from('cr_creator_conversation_members_15').insert(inviteIds.map(user_id=>({conversation_id:room.id,user_id,role:'member',status:'invited'})));if(invited.error){status.textContent='Room created. Some invitations could not be sent: '+invited.error.message;await loadGroupRooms(room.id);button.disabled=false;return}}
 form.reset();status.textContent='Private room created'+(inviteIds.length?' and '+inviteIds.length+' invitation(s) sent.':'.');await loadGroupRooms(room.id);button.disabled=false;
}
async function sendGroupRoomMessage(event){
 event.preventDefault();const form=event.currentTarget,body=$('#ne-group-message-body'),status=$('#ne-group-message-status'),button=form.querySelector('button[type=submit]'),value=(body?.value||'').trim(),announcement=$('#ne-group-announcement')?.checked;
 if(!value||!groupRoomId||!user)return;
 const message=(announcement?'[ANNOUNCEMENT] ':'')+value;if(message.length>4000){status.textContent='Messages are limited to 4,000 characters.';return}
 button.disabled=true;const {error}=await DB().from('cr_creator_messages_15').insert({conversation_id:groupRoomId,sender_id:user.id,body:message});
 if(error){status.textContent='Message not sent: '+error.message;button.disabled=false;return}
 body.value='';if($('#ne-group-announcement'))$('#ne-group-announcement').checked=false;status.textContent=announcement?'Team announcement posted.':'Message sent.';await loadGroupRooms(groupRoomId);button.disabled=false;
}
async function acceptGroupRoom(id){
 const {error}=await DB().from('cr_creator_conversation_members_15').update({status:'active',joined_at:new Date().toISOString()}).eq('conversation_id',id).eq('user_id',user.id).eq('status','invited');
 if(error){msg('#ne-group-create-status','Invitation could not be accepted: '+error.message);return}
 await loadGroupRooms(id);msg('#ne-group-create-status','You joined the collaboration room.');
}

async function loadFollowingFeed(){
 const host=$('#ne-following-feed');if(!host)return;
 if(!user){host.innerHTML='<p class="ne-muted">Sign in to see activity from creators you follow.</p>';return}
 host.innerHTML='<p class="ne-muted">Loading your creator feed…</p>';
 const {data:follows,error:fErr}=await DB().from('community_follows').select('followed_id').eq('follower_id',user.id);
 if(fErr){host.innerHTML='<p class="ne-muted">Your following feed could not be loaded: '+esc(fErr.message)+'</p>';return}
 const ids=(follows||[]).map(x=>x.followed_id);
 if(!ids.length){host.innerHTML='<p class="ne-muted">Your feed is waiting for its first follow. Follow creators in the directory to see their public stories and milestones here.</p>';return}
 const [profiles,projects,segments,badges]=await Promise.all([
  DB().from('podcasting_profiles').select('id,display_name,username,avatar_url').in('id',ids),
  DB().from('neverending_projects').select('id,title,genre,owner_id,updated_at,published_at,created_at,visibility,status').in('owner_id',ids).eq('visibility','public').in('status',['active','completed']).order('updated_at',{ascending:false}).limit(40),
  DB().from('neverending_segments').select('id,project_id,creator_id,title,segment_number,duration_seconds,created_at').in('creator_id',ids).eq('status','published').order('created_at',{ascending:false}).limit(60),
  DB().from('podcast_creator_badges').select('user_id,badge_key,awarded_at,metadata').in('user_id',ids).order('awarded_at',{ascending:false}).limit(40)
 ]);
 const profileMap=new Map((profiles.data||[]).map(p=>[p.id,p]));
 const projectRows=projects.data||[],projectMap=new Map(projectRows.map(p=>[p.id,p]));
 const events=[];
 projectRows.forEach(p=>{const who=profileMap.get(p.owner_id);if(who)events.push({at:p.published_at||p.updated_at||p.created_at,kind:'story',who,title:'Shared a public Crowtinuous story',detail:p.title,href:'./listen/?project='+encodeURIComponent(p.id)})});
 (segments.data||[]).forEach(seg=>{const who=profileMap.get(seg.creator_id),project=projectMap.get(seg.project_id);if(who&&project)events.push({at:seg.created_at,kind:'voice',who,title:'Added a published voice contribution',detail:(seg.title||'Contribution')+' · '+project.title,href:'./listen/?project='+encodeURIComponent(project.id)})});
 (badges.data||[]).filter(b=>b.metadata?.is_public===true).forEach(b=>{const who=profileMap.get(b.user_id);if(who)events.push({at:b.awarded_at,kind:'badge',who,title:'Earned a creator achievement',detail:b.badge_key.replaceAll('_',' '),href:'./profile/?id='+encodeURIComponent(b.user_id)})});
 events.sort((a,b)=>new Date(b.at||0)-new Date(a.at||0));
 host.innerHTML=events.slice(0,40).map(ev=>'<article class="ne-follow-feed-item"><span class="ne-follow-feed-icon">'+(ev.kind==='story'?'✦':ev.kind==='badge'?'★':'♫')+'</span><div><b>'+esc(ev.who.display_name||ev.who.username||'Creator')+' '+esc(ev.title.toLowerCase())+'</b><p><a href="'+ev.href+'">'+esc(ev.detail||'View creator activity')+'</a></p><small>'+new Date(ev.at).toLocaleString()+'</small></div></article>').join('')||'<p class="ne-muted">No new public activity from the creators you follow yet. Their published stories and achievements will appear here.</p>';
}
async function toggleNetworkFollow(id,button){
 if(!user||id===user.id||!networkPublicIds.has(id))return;
 const following=networkFollowIds.has(id);button.disabled=true;
 const result=following?await DB().from('community_follows').delete().eq('follower_id',user.id).eq('followed_id',id):await DB().from('community_follows').insert({follower_id:user.id,followed_id:id});
 if(result.error){msg('#ne-network-status','Could not '+(following?'unfollow':'follow')+' creator: '+result.error.message);button.disabled=false;return}
 if(following)networkFollowIds.delete(id);else networkFollowIds.add(id);
 msg('#ne-network-status',following?'You unfollowed this creator.':'You are now following this creator. They may receive a community notification.');
 renderNetwork();
}
async function init(){
 const nav=$('[data-header] nav');if(nav&&!nav.querySelector('a[href$="/neverending/"]')){const a=document.createElement('a');a.href='../neverending/';a.textContent='Crowtinuous';nav.appendChild(a)}
 if(!DB()){msg('#ne-auth-label','Podcasting database client unavailable');msg('#ne-auth-help','Refresh the page or sign in again.');return}
 const {data:{user:u},error}=await DB().auth.getUser();if(error)console.warn(error);user=u||null;
 msg('#ne-auth-label',user?'Signed in · '+(user.email||user.id):'You are not signed in');
 msg('#ne-auth-help',user?'Your projects, invitations and contributions sync through CrowRules Podcasting.':'Sign in to create shared projects, claim turns and upload contributions.');
 if(!user){msg('#ne-project-status','Sign in to use the shared Crowtinuous workspace.');$('#ne-project-form').querySelector('button').disabled=true;return}
 $('#ne-project-form')?.addEventListener('submit',create);
 $('#ne-project-select')?.addEventListener('change',async e=>{activeId=e.target.value;await loadLedger()});
 $('#ne-project-list')?.addEventListener('click',async e=>{const b=e.target.closest('[data-ne-open]');if(b){activeId=b.dataset.neOpen;renderProjects();await loadLedger();$('#ne-ledger').scrollIntoView({behavior:'smooth',block:'nearest'})}});
 $('#ne-invite-user')?.addEventListener('change',e=>{if($('#ne-invite-button'))$('#ne-invite-button').disabled=!e.target.value});$('#ne-invite-button')?.addEventListener('click',invite);$('#ne-claim')?.addEventListener('click',claim);
 $('#ne-notification-list')?.addEventListener('click',async e=>{const read=e.target.closest('[data-notification-read]');if(read){read.disabled=true;await markNotificationRead(read.dataset.notificationRead);return}const open=e.target.closest('[data-notification-open]');if(open){const id=open.dataset.notificationOpen;if(projects.some(p=>p.id===id)){activeId=id;renderProjects();await loadLedger();$('#ne-ledger').scrollIntoView({behavior:'smooth',block:'start'})}await DB().from('neverending_notifications').update({read_at:new Date().toISOString()}).eq('user_id',user.id).eq('project_id',id).is('read_at',null);await loadNotifications()}});
 $('#ne-notification-mark-all')?.addEventListener('click',markAllNotificationsRead);
 $('#ne-invitation-list')?.addEventListener('click',async e=>{const b=e.target.closest('[data-ne-invitation]');if(b){b.disabled=true;await respondInvitation(b.dataset.project,b.dataset.neInvitation);return}const cancel=e.target.closest('[data-ne-cancel-invitation]');if(cancel){cancel.disabled=true;await cancelInvitation(cancel.dataset.project,cancel.dataset.user)}});
 $('#ne-start')?.addEventListener('click',start);$('#ne-stop')?.addEventListener('click',stop);
 $('#ne-pause')?.addEventListener('click',()=>{if(recorder?.state==='recording'){recorder.pause();elapsed+=Date.now()-started;$('#ne-pause').disabled=true;$('#ne-resume').disabled=false;setStatus('Recording paused');updateClock()}});
 $('#ne-resume')?.addEventListener('click',()=>{if(recorder?.state==='paused'){recorder.resume();started=Date.now();$('#ne-pause').disabled=false;$('#ne-resume').disabled=true;setStatus('Recording in progress',true)}});
 $('#ne-download')?.addEventListener('click',download);$('#ne-upload')?.addEventListener('click',submit);$('#ne-ledger')?.addEventListener('submit',async e=>{const form=e.target.closest('[data-ne-note-form]');if(!form)return;e.preventDefault();const p=active(),fd=new FormData(form),status=form.querySelector('[data-ne-note-status]'),button=form.querySelector('button[type=submit]');if(!p||!user)return;button.disabled=true;const {error}=await DB().from('neverending_story_notes').insert({project_id:p.id,author_id:user.id,note_type:fd.get('note_type'),title:String(fd.get('title')||'').trim(),body:String(fd.get('body')||'').trim(),is_private:false});if(error){status.textContent='Team note could not be posted: '+fail('Post team note',error);button.disabled=false;return}await loadLedger()});
 $('#ne-ledger')?.addEventListener('change',async e=>{const sel=e.target.closest('[data-ne-team-role]');if(!sel)return;sel.disabled=true;await manageTeamMember(activeId,sel.dataset.user,'role',sel.value)});
 $('#ne-ledger')?.addEventListener('click',async e=>{const remove=e.target.closest('[data-ne-team-remove]');if(remove){if(!confirm('Remove this creator from the project team? Their published contribution credits remain.'))return;remove.disabled=true;await manageTeamMember(activeId,remove.dataset.user,'remove');return}const b=e.target.closest('#ne-assemble-next');if(b){b.disabled=true;try{await assembleNext()}catch(err){msg('#ne-project-status','Assembly failed: '+fail('Assemble master',err));b.disabled=false}return}await review(e)});
 await refresh();await loadInvitations();await loadNotifications();notificationChannel=DB().channel('neverending-notifications-'+user.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'neverending_notifications',filter:'user_id=eq.'+user.id},()=>loadNotifications()).subscribe();window.addEventListener('pagehide',()=>{if(notificationChannel)DB().removeChannel(notificationChannel);if(groupRoomChannel)DB().removeChannel(groupRoomChannel)});await loadNetwork();await loadFollowingFeed();renderCommunityInbox();await loadGroupProjectInviteOptions();await loadGroupRooms('');await loadCredits();
 $('#ne-publish-project')?.addEventListener('change',renderPublishing);$('#ne-save-presentation')?.addEventListener('click',savePresentation);$('#ne-publish-toggle')?.addEventListener('click',togglePublication);$('#ne-schedule-release')?.addEventListener('click',scheduleRelease);
 $('#ne-message-peer')?.addEventListener('change',e=>loadCommunityInbox(e.target.value));$('#ne-group-create-form')?.addEventListener('submit',createGroupRoom);$('#ne-group-project')?.addEventListener('change',loadGroupProjectInviteOptions);$('#ne-group-room-select')?.addEventListener('change',e=>loadGroupRooms(e.target.value));$('#ne-group-message-form')?.addEventListener('submit',sendGroupRoomMessage);$('#ne-group-file-form')?.addEventListener('submit',uploadGroupRoomFile);$('#ne-group-doc-form')?.addEventListener('submit',createGroupRoomDoc);$('#ne-group-task-form')?.addEventListener('submit',createGroupRoomTask);$('#ne-group-tasks')?.addEventListener('click',e=>{const b=e.target.closest('[data-ne-task-save]');if(!b)return;const id=b.dataset.neTaskSave,select=$('[data-ne-task-status="'+id+'"]');if(select)updateGroupRoomTaskStatus(id,select.value)});$('#ne-group-invitations')?.addEventListener('click',e=>{const b=e.target.closest('[data-ne-room-accept]');if(b){b.disabled=true;acceptGroupRoom(b.dataset.neRoomAccept)}});$('#ne-message-form')?.addEventListener('submit',sendCommunityMessage);$('#ne-creator-search')?.addEventListener('input',renderNetwork);$('#ne-project-search')?.addEventListener('input',renderNetwork);
 $('#ne-creators')?.addEventListener('click',async e=>{const follow=e.target.closest('[data-ne-follow]');if(follow){await toggleNetworkFollow(follow.dataset.neFollow,follow);await loadFollowingFeed();return}const b=e.target.closest('[data-ne-network-invite]');if(!b)return;if(!active()){msg('#ne-invite-status','Open or create a project first, then invite a creator.');return}$('#ne-invite-user').value=b.dataset.neNetworkInvite;await invite()});
 DB().channel('neverending-live-'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'neverending_segments'},()=>refresh()).on('postgres_changes',{event:'*',schema:'public',table:'neverending_turns'},()=>loadLedger()).on('postgres_changes',{event:'*',schema:'public',table:'neverending_activity'},()=>{loadLedger();loadNotifications()}).on('postgres_changes',{event:'*',schema:'public',table:'neverending_story_documents',filter:'project_id=eq.'+activeId},()=>loadLedger()).on('postgres_changes',{event:'INSERT',schema:'public',table:'neverending_story_document_versions',filter:'project_id=eq.'+activeId},()=>loadLedger()).on('postgres_changes',{event:'*',schema:'public',table:'crowtinuos_collaboration',filter:'project_id=eq.'+activeId},()=>loadLedger()).on('postgres_changes',{event:'*',schema:'public',table:'neverending_notifications',filter:'user_id=eq.'+user.id},()=>loadNotifications()).subscribe();
 window.addEventListener('beforeunload',()=>{if(recorder&&recorder.state!=='inactive')recorder.stop();cleanup();if(blobUrl)URL.revokeObjectURL(blobUrl)});
}
document.addEventListener('DOMContentLoaded',init);
})();