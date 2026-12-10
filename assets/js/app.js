(()=> {
const BASE=location.pathname.includes('/podcasting/')?'/podcasting/':'/';
const $=(s,r=document)=>r.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), slug=v=>String(v||'show').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'show', db=()=>window.CRDB;
let user=null,creatorId=null,shows=[];
let recordingStream=null,mediaRecorder=null,recordingChunks=[],recordingBlob=null,recordingUrl=null,recordingTimer=null,recordingStartedAt=0,recordingElapsed=0;
const msg=(el,t,b=false)=>{if(el){el.textContent=t;el.className='form-message'+(b?' error':'')}};
const urlFor=(path,id)=>BASE+path+'/?id='+encodeURIComponent(id);
function youtubeId(value){
 if(!value)return null;
 const raw=String(value).trim();
 if(/^[a-zA-Z0-9_-]{11}$/.test(raw))return raw;
 try{
  const u=new URL(raw);let id='';
  if(u.hostname==='youtu.be'||u.hostname.endsWith('.youtu.be'))id=u.pathname.split('/').filter(Boolean)[0]||'';
  else if(u.hostname.includes('youtube.com'))id=u.searchParams.get('v')||((u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)||[])[1]||'');
  return /^[a-zA-Z0-9_-]{11}$/.test(id)?id:null;
 }catch{return null}
}
function videoEmbed(id){return id?'<div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'" title="YouTube video player" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>':''}
async function session(){if(!db())throw Error('Database client did not load.');const {data,error}=await db().auth.getSession();if(error)throw error;user=data.session?.user||null;return user}
async function getCreator(){
 const m=await db().from('members').select('id,display_name,first_name,last_name').eq('user_id',user.id).maybeSingle();if(m.error)throw m.error;
 if(m.data){const c=await db().from('creators').select('id,display_name,name,is_active,created_at').eq('member_id',m.data.id).eq('is_active',true).order('created_at',{ascending:true}).limit(1).maybeSingle();if(c.error)throw c.error;
 if(c.data){creatorId=c.data.id;return {display_name:c.data.display_name||c.data.name||m.data.display_name||[m.data.first_name,m.data.last_name].filter(Boolean).join(' ')||user.email}}}
 throw Error('Your account is signed in, but it does not have an active podcast creator profile. Choose Creator when creating a new account, or ask a CrowRules administrator to activate creator access.');
}
async function loadShows(){const {data,error}=await db().from('podcasts').select('id,title,slug,category,description,artwork_url,status,total_plays').eq('status','published').order('created_at',{ascending:false}).limit(60);if(error)throw error;shows=data||[];return shows}
function header(){const h=$('[data-header]');if(h)h.innerHTML='<div class="shell nav"><a class="brand" href="'+BASE+'">CROWRULES <b>PODCASTING</b></a><nav class="links"><a href="'+BASE+'">Home</a><a href="'+BASE+'shows/">Shows</a><a href="'+BASE+'episodes/">Episodes</a><a href="'+BASE+'rankings/">Rankings</a><a href="'+BASE+'studio/">Creator Studio</a><a href="'+BASE+'auth/">Account</a></nav><span class="pill" data-db-status role="status" aria-live="polite">Connecting…</span></div>'}
async function checkConnection(){const badge=$('[data-db-status]');if(!db()){if(badge)badge.textContent='Database unavailable';return}try{const {error}=await db().from('podcasts').select('id').limit(1);if(error)throw error;if(badge){badge.textContent='Supabase connected';badge.classList.add('connected')}}catch(e){console.warn(e);if(badge){badge.textContent='Connection issue';badge.classList.add('error')}}}
function showCard(s){return '<article class="card show-card"><a class="art art-large" href="'+urlFor('show',s.id)+'">'+(s.artwork_url?'<img src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork">':'CR')+'</a><div class="meta">'+esc(s.category||'Podcast')+'</div><h3><a href="'+urlFor('show',s.id)+'">'+esc(s.title)+'</a></h3><p>'+esc(s.description||'')+'</p><a class="btn secondary" href="'+urlFor('show',s.id)+'">Explore show</a></article>'}
async function home(){const el=$('[data-shows]');if(!el)return;try{await loadShows();el.innerHTML=shows.length?shows.slice(0,4).map(showCard).join(''):'<div class="empty">No published shows yet. Check back soon.</div>'}catch(e){el.innerHTML='<div class="empty">The show directory is temporarily unavailable.</div>'}}
async function authPage(){const el=$('[data-auth]');if(!el)return;try{await session()}catch(e){el.textContent=e.message;return}if(user){const pendingRole=sessionStorage.getItem('cr_oauth_signup_role');if(pendingRole){try{await db().auth.updateUser({data:{app:'podcasting',signup_role:pendingRole,creator_type:'podcasting',display_name:user.user_metadata?.full_name||user.user_metadata?.name||user.email?.split('@')[0]||'Creator'}})}catch(e){console.warn('Could not save OAuth signup preference:',e)}finally{sessionStorage.removeItem('cr_oauth_signup_role')}}el.innerHTML='<div class="panel"><h2>You are signed in</h2><p>'+esc(user.email||user.user_metadata?.full_name||'Your CrowRules account')+'</p><a class="btn" href="'+BASE+'studio/">Open Creator Studio</a> <button class="secondary" data-signout>Sign out</button></div>';return}
el.innerHTML='<div class="panel auth-panel" style="max-width:560px;margin:auto"><div class="row"><h2>Welcome to CrowRules</h2><span class="pill">One account</span></div><p class="muted">Sign in or create your account using a social account.</p><div class="oauth-grid"><button class="oauth-button" type="button" data-oauth="discord"><span class="oauth-mark">D</span>Continue with Discord</button><button class="oauth-button" type="button" data-oauth="twitch"><span class="oauth-mark">T</span>Continue with Twitch</button><button class="oauth-button" type="button" data-oauth="azure"><span class="oauth-mark">M</span>Continue with Microsoft</button><button class="oauth-button" type="button" data-oauth="google"><span class="oauth-mark">G</span>Continue with Google</button></div><div class="auth-divider"><span>or use email</span></div><div class="field"><label>Email</label><input id="email" type="email" autocomplete="email" required></div><div class="field" style="margin-top:12px"><label>Password</label><input id="password" type="password" minlength="8" autocomplete="current-password" required></div><div class="field" style="margin-top:12px"><label>Creating an account as</label><select id="signup-role"><option value="Listener">Listener</option><option value="Creator">Podcast creator</option></select><p class="small">Choose Creator if you want to publish shows and episodes. Social sign-ups save this preference to your account profile.</p></div><div class="actions"><button class="primary" data-login>Sign in</button><button class="secondary" data-signup>Create account</button></div><div class="form-message" data-auth-message role="status" aria-live="polite"></div></div>'}
async function studio(){
 const el=$('[data-studio]');if(!el)return;
 try{
  await session();if(!user){el.innerHTML='<div class="panel"><h2>Sign in to your studio</h2><p>Create shows, upload audio and publish episodes from one place.</p><a class="btn" href="'+BASE+'auth/">Sign in / Create account</a></div>';return}
  const p=await getCreator();const q=await db().from('podcasts').select('id,title,slug,category,description,status,total_plays').eq('creator_id',creatorId).order('created_at',{ascending:false});if(q.error)throw q.error;shows=q.data||[];
  const ids=shows.map(s=>s.id);let eps=[];if(ids.length){const r=await db().from('podcast_episodes').select('id,podcast_id,title,status,is_published,audio_url,video_url,youtube_video_id,created_at,season_number,episode_number').in('podcast_id',ids).order('created_at',{ascending:false});if(r.error)throw r.error;eps=r.data||[]}
  el.innerHTML='<div class="row"><div><div class="eyebrow">Creator workspace</div><h2>Welcome, '+esc(p.display_name||user.email)+'.</h2><p class="muted">Your shows, seasons, video and episode publishing.</p></div><button class="secondary" data-signout>Sign out</button></div><div class="grid stats" style="margin:20px 0"><div class="card"><div class="eyebrow">Your shows</div><h2>'+shows.length+'</h2></div><div class="card"><div class="eyebrow">Episodes</div><h2>'+eps.length+'</h2></div><div class="card"><div class="eyebrow">Published</div><h2>'+eps.filter(e=>e.is_published).length+'</h2></div></div><section class="panel recording-panel" style="margin:18px 0"><div class="eyebrow">Recording booth</div><h2>Record a new episode</h2><p class="muted">Record your voice in the browser. When you save, CrowRules uploads the audio and creates an episode in the selected show episode list.</p><div class="form-grid"><div class="field"><label>Show</label><select data-record-show required>'+(shows.length?shows.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join(''):'<option value="">Create a show first</option>')+'</select></div><div class="field"><label>Episode title</label><input data-record-title maxlength="180" placeholder="Give this recording a title"></div><div class="field"><label>Season</label><input data-record-season type="number" min="0" value="1"></div><div class="field"><label>Episode number</label><input data-record-number type="number" min="1" placeholder="Optional"></div></div><div class="field"><label>Description (optional)</label><textarea data-record-description maxlength="4000" placeholder="What is this episode about?"></textarea></div><div class="recording-status" data-record-status role="status" aria-live="polite">Microphone is ready when you are.</div><div class="recording-clock" data-record-clock>00:00</div><div class="actions recording-actions"><button class="primary" type="button" data-record-start '+(!shows.length?'disabled':'')+'>Start recording</button><button class="secondary" type="button" data-record-pause disabled>Pause</button><button class="secondary" type="button" data-record-resume disabled>Resume</button><button class="secondary" type="button" data-record-stop disabled>Stop</button><button class="primary" type="button" data-record-save disabled>Save as episode</button></div><audio data-record-preview controls hidden style="width:100%;margin-top:14px"></audio><p class="small">Microphone permission is requested only when you start. Recordings stay in your browser until you choose Save as episode. Saving creates a draft; publish it from your episode list when ready.</p></section><div class="grid"><section class="panel"><div class="eyebrow">Start here</div><h2>Create a show</h2><form data-create-show class="stack"><div class="field"><label>Show title</label><input name="title" maxlength="150" required placeholder="Your podcast name"></div><div class="field"><label>Category</label><input name="category" maxlength="80" placeholder="Conversation, culture, stories…"></div><div class="field"><label>Description</label><textarea name="description" maxlength="2000" required placeholder="What is your show about?"></textarea></div><div class="field"><label>Show artwork (optional)</label><input name="artwork" type="file" accept="image/jpeg,image/png,image/webp"></div><button class="primary">Create show</button><div class="form-message" data-show-message></div></form></section><section class="panel"><div class="eyebrow">Publish an episode</div><h2>Upload audio or add video</h2><form data-create-episode class="stack"><div class="field"><label>Show</label><select name="podcast_id" required>'+(shows.length?shows.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join(''):'<option value="">Create a show first</option>')+'</select></div><div class="field"><label>Episode title</label><input name="title" maxlength="180" required></div><div class="field"><label>Episode description</label><textarea name="description" maxlength="4000"></textarea></div><div class="form-grid"><div class="field"><label>Season</label><input name="season_number" type="number" min="0" value="1"></div><div class="field"><label>Episode number</label><input name="episode_number" type="number" min="1" placeholder="Optional"></div></div><div class="field"><label>Audio file (optional if adding YouTube video)</label><input name="audio" type="file" accept="audio/*"></div><div class="field"><label>YouTube video URL (optional)</label><input name="youtube_url" type="url" placeholder="https://www.youtube.com/watch?v=…"><p class="small">Paste a YouTube watch, youtu.be, Shorts, or live URL. The video will appear on the episode page.</p></div><button class="primary" '+(!shows.length?'disabled':'')+'>Save episode draft</button><div class="form-message" data-episode-message></div><p class="small">Audio uploads use the existing CrowRules media bucket. You may publish the episode after saving the draft.</p></form></section></div><section class="panel" style="margin-top:18px"><div class="eyebrow">Production ledger</div><h2>Your shows and episodes</h2>'+(shows.length?shows.map(s=>'<div class="show-row"><a class="art" href="'+urlFor('show',s.id)+'">CR</a><div class="row-main"><b>'+esc(s.title)+'</b><p>'+esc(s.category||'Podcast')+' · '+esc(s.status)+'</p><a href="'+urlFor('show',s.id)+'">Open show page</a></div><span class="pill">'+eps.filter(e=>e.podcast_id===s.id).length+' episodes</span><button class="secondary" data-publish-show="'+s.id+'" '+(s.status==='published'?'disabled':'')+'>Publish show</button></div>').join(''):'<div class="empty">Your first show will appear here.</div>')+(eps.length?eps.map(e=>'<div class="episode-row"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p>'+esc(shows.find(s=>s.id===e.podcast_id)?.title||'Show')+' · Season '+esc(e.season_number??1)+' · '+esc(e.status||'draft')+(e.youtube_video_id?' · YouTube':'')+'</p></div><a href="'+urlFor('episode',e.id)+'">Episode page</a>'+(e.audio_url?'<button class="secondary" data-preview="'+esc(e.audio_url)+'">Preview</button>':'')+'<button class="secondary" data-edit-episode="'+e.id+'">Edit</button><button class="secondary" data-delete-episode="'+e.id+'">Delete</button><button class="secondary" data-publish-episode="'+e.id+'" '+(e.is_published?'disabled':'')+'>Publish episode</button></div>').join(''):'')+'</section><div class="form-message" data-studio-message></div>';
 }catch(e){el.innerHTML='<div class="panel"><h2>Creator access needed</h2><p>'+esc(e.message)+'</p><a class="btn secondary" href="'+BASE+'auth/">Account</a></div>'}
}
async function createShow(form){
 const fd=new FormData(form),title=String(fd.get('title')).trim(),file=fd.get('artwork');let artworkUrl=null;
 if(file?.size){const path=user.id+'/shows/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await db().storage.from('cr-podcast-artwork').upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;artworkUrl=db().storage.from('cr-podcast-artwork').getPublicUrl(path).data.publicUrl}
 const {error}=await db().from('podcasts').insert({creator_id:creatorId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),category:String(fd.get('category')||'').trim()||'Podcast',description:String(fd.get('description')||'').trim(),artwork_url:artworkUrl,status:'draft'});if(error)throw error;await studio();msg($('[data-studio-message]'),'Show created. Add seasons and episodes to your show.');
}
async function createEpisode(form){
 const fd=new FormData(form),file=fd.get('audio'),podcastId=String(fd.get('podcast_id')),title=String(fd.get('title')).trim(),youtubeUrl=String(fd.get('youtube_url')||'').trim(),videoId=youtubeId(youtubeUrl);
 if(!file?.size&&!videoId)throw Error('Add an audio file, a valid YouTube URL, or both.');
 if(youtubeUrl&&!videoId)throw Error('That YouTube URL is not recognized. Paste a standard YouTube, youtu.be, Shorts, or live video link.');
 if(file?.size>500*1024*1024)throw Error('Audio file must be 500 MB or smaller.');
 if(!shows.some(s=>s.id===podcastId))throw Error('Choose one of your shows.');
 let audioUrl=null,path=null;
 if(file?.size){path=user.id+'/'+podcastId+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const up=await db().storage.from('crowrules-podcast-published').upload(path,file,{contentType:file.type||'audio/mpeg',upsert:false});if(up.error)throw up.error;audioUrl=db().storage.from('crowrules-podcast-published').getPublicUrl(path).data.publicUrl}
 const row={podcast_id:podcastId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),description:String(fd.get('description')||'').trim(),season_number:Number(fd.get('season_number')||1),episode_number:fd.get('episode_number')?Number(fd.get('episode_number')):null,audio_url:audioUrl,video_url:youtubeUrl||null,youtube_video_id:videoId,status:'draft',is_published:false,is_active:true,access_level:'free'};
 const {error}=await db().from('podcast_episodes').insert(row);if(error){if(path)await db().storage.from('crowrules-podcast-published').remove([path]);throw error}
 await studio();msg($('[data-studio-message]'),'Episode draft saved with its season and media details.');
}


async function openEpisodeEditor(id){
 const host=$('[data-studio]');if(!host)return;
 const q=await db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,show_notes,transcript,is_explicit,tags').eq('id',id).maybeSingle();
 if(q.error)throw q.error;if(!q.data)throw Error('Episode not found or you do not have permission to edit it.');
 const e=q.data;
 let panel=$('[data-episode-editor]',host);if(panel)panel.remove();
 host.insertAdjacentHTML('beforeend','<section class="panel episode-editor" data-episode-editor><div class="row"><div><div class="eyebrow">Episode editor</div><h2>Edit episode</h2></div><button class="secondary" type="button" data-close-editor>Close</button></div><form data-edit-episode-form data-id="'+esc(e.id)+'" class="stack"><div class="field"><label>Episode title</label><input name="title" maxlength="180" required value="'+esc(e.title)+'"></div><div class="field"><label>Description</label><textarea name="description" maxlength="4000">'+esc(e.description||'')+'</textarea></div><div class="form-grid"><div class="field"><label>Season</label><input name="season_number" type="number" min="0" value="'+esc(e.season_number??1)+'"></div><div class="field"><label>Episode number</label><input name="episode_number" type="number" min="1" value="'+esc(e.episode_number??'')+'"></div></div><div class="field"><label>YouTube video URL</label><input name="youtube_url" type="url" value="'+esc(e.video_url||'')+'" placeholder="https://youtu.be/…"></div><div class="field"><label>Replace audio file (optional)</label><input name="audio" type="file" accept="audio/*"><p class="small">Leave blank to keep the current audio.</p></div><div class="field"><label>Show notes</label><textarea name="show_notes" maxlength="12000">'+esc(e.show_notes||'')+'</textarea></div><div class="field"><label>Transcript</label><textarea name="transcript" maxlength="100000">'+esc(e.transcript||'')+'</textarea></div><label class="check-row"><input type="checkbox" name="is_explicit" '+(e.is_explicit?'checked':'')+'> Contains explicit content</label><div class="form-message" data-edit-message></div><div class="actions"><button class="primary">Save episode changes</button><button class="secondary" type="button" data-delete-episode="'+esc(e.id)+'">Delete episode</button></div></form></section>');
 panel=$('[data-episode-editor]',host);panel.scrollIntoView({behavior:'smooth',block:'start'});
}
async function deleteEpisode(id){
 const q=await db().from('podcast_episodes').select('id,podcast_id,audio_url').eq('id',id).maybeSingle();
 if(q.error)throw q.error;
 if(!q.data||!shows.some(s=>s.id===q.data.podcast_id))throw Error('Episode not found or you do not have permission to delete it.');
 const episode=q.data;
 const {data:deleted,error}=await db().from('podcast_episodes').delete().eq('id',id).eq('podcast_id',episode.podcast_id).select('id').maybeSingle();
 if(error)throw error;
 if(!deleted)throw Error('The episode was not deleted. Check your creator permissions and try again.');
 let mediaWarning='';
 if(episode.audio_url){
  try{
   const pathname=new URL(episode.audio_url).pathname;
   const marker='/storage/v1/object/public/crowrules-podcast-published/';
   const at=pathname.indexOf(marker);
   if(at>=0){
    const path=decodeURIComponent(pathname.slice(at+marker.length));
    if(path.startsWith(user.id+'/'+episode.podcast_id+'/')){
     const removed=await db().storage.from('crowrules-podcast-published').remove([path]);
     if(removed.error)mediaWarning=' The episode was deleted, but its audio file could not be removed from storage.';
    }
   }
  }catch(err){console.warn('Episode media cleanup failed:',err);mediaWarning=' The episode was deleted, but its audio file may remain in storage.'}
 }
 await studio();
 msg($('[data-studio-message]'),'Episode deleted successfully.'+mediaWarning,!!mediaWarning);
}

async function saveEpisodeEdit(form){
 const id=form.dataset.id,fd=new FormData(form),title=String(fd.get('title')||'').trim(),youtubeUrl=String(fd.get('youtube_url')||'').trim(),videoId=youtubeId(youtubeUrl),file=fd.get('audio');
 if(!title)throw Error('Episode title is required.');
 if(youtubeUrl&&!videoId)throw Error('Enter a valid YouTube video URL.');
 const season=Number(fd.get('season_number')||0),number=fd.get('episode_number')?Number(fd.get('episode_number')):null;
 if(!Number.isInteger(season)||season<0|| (number!==null&&(!Number.isInteger(number)||number<1)))throw Error('Season and episode numbers must be valid whole numbers.');
 const patch={title,description:String(fd.get('description')||'').trim(),season_number:season,episode_number:number,video_url:youtubeUrl||null,youtube_video_id:videoId,show_notes:String(fd.get('show_notes')||'').trim()||null,transcript:String(fd.get('transcript')||'').trim()||null,is_explicit:fd.get('is_explicit')==='on',updated_at:new Date().toISOString()};
 let uploadedPath=null;
 if(file?.size){
  if(file.size>500*1024*1024)throw Error('Audio file must be 500 MB or smaller.');
  const old=await db().from('podcast_episodes').select('podcast_id').eq('id',id).maybeSingle();if(old.error)throw old.error;if(!old.data)throw Error('Episode not found.');
  uploadedPath=user.id+'/'+old.data.podcast_id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  const up=await db().storage.from('crowrules-podcast-published').upload(uploadedPath,file,{contentType:file.type||'audio/mpeg',upsert:false});if(up.error)throw up.error;
  patch.audio_url=db().storage.from('crowrules-podcast-published').getPublicUrl(uploadedPath).data.publicUrl;
 }
 const {error}=await db().from('podcast_episodes').update(patch).eq('id',id);if(error){if(uploadedPath)await db().storage.from('crowrules-podcast-published').remove([uploadedPath]);throw error}
 await studio();msg($('[data-studio-message]'),'Episode updated successfully. Its public episode page and show listing now use the saved details.');
}

function setRecordStatus(text,isError=false){const el=$('[data-record-status]');if(el){el.textContent=text;el.classList.toggle('error',isError)}}
function updateRecordClock(){const total=recordingElapsed+(mediaRecorder&&mediaRecorder.state==='recording'?(Date.now()-recordingStartedAt):0);const sec=Math.floor(total/1000),m=String(Math.floor(sec/60)).padStart(2,'0'),s=String(sec%60).padStart(2,'0');const clock=$('[data-record-clock]');if(clock)clock.textContent=m+':'+s}
function releaseRecordingStream(){if(recordingStream){recordingStream.getTracks().forEach(t=>t.stop());recordingStream=null}}
async function startRecording(){
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('This browser does not support in-browser audio recording. Try a current version of Chrome, Edge, or Firefox over HTTPS.');
 if(mediaRecorder&&mediaRecorder.state!=='inactive')throw Error('A recording is already in progress.');
 recordingChunks=[];recordingBlob=null;if(recordingUrl){URL.revokeObjectURL(recordingUrl);recordingUrl=null}
 const preview=$('[data-record-preview]');if(preview){preview.pause();preview.removeAttribute('src');preview.hidden=true}
 recordingStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
 const candidates=['audio/webm;codecs=opus','audio/webm','audio/mp4'];const mime=candidates.find(t=>MediaRecorder.isTypeSupported(t));
 mediaRecorder=mime?new MediaRecorder(recordingStream,{mimeType:mime}):new MediaRecorder(recordingStream);
 mediaRecorder.ondataavailable=e=>{if(e.data&&e.data.size)recordingChunks.push(e.data)};
 mediaRecorder.onerror=e=>{setRecordStatus(e.error?.message||'Recording failed.',true);releaseRecordingStream()};
 mediaRecorder.onstop=()=>{
  recordingBlob=new Blob(recordingChunks,{type:mediaRecorder.mimeType||'audio/webm'});releaseRecordingStream();
  if(recordingUrl)URL.revokeObjectURL(recordingUrl);recordingUrl=URL.createObjectURL(recordingBlob);
  const p=$('[data-record-preview]');if(p){p.src=recordingUrl;p.hidden=false}
  const save=$('[data-record-save]');if(save)save.disabled=!recordingBlob||!recordingBlob.size;
  setRecordStatus('Recording ready. Preview it, then save it to your selected show.');
  if(recordingTimer){clearInterval(recordingTimer);recordingTimer=null}updateRecordClock();
  const start=$('[data-record-start]'),pause=$('[data-record-pause]'),resume=$('[data-record-resume]'),stop=$('[data-record-stop]');
  if(start)start.disabled=false;if(pause)pause.disabled=true;if(resume)resume.disabled=true;if(stop)stop.disabled=true;
 };
 mediaRecorder.start(1000);recordingStartedAt=Date.now();recordingElapsed=0;recordingTimer=setInterval(updateRecordClock,250);
 const start=$('[data-record-start]'),pause=$('[data-record-pause]'),resume=$('[data-record-resume]'),stop=$('[data-record-stop]');
 if(start)start.disabled=true;if(pause)pause.disabled=false;if(resume)resume.disabled=true;if(stop)stop.disabled=false;
 setRecordStatus('Recording… speak naturally. You can pause or stop when finished.');
}
function pauseRecording(){if(!mediaRecorder||mediaRecorder.state!=='recording')return;recordingElapsed+=Date.now()-recordingStartedAt;mediaRecorder.pause();if(recordingTimer){clearInterval(recordingTimer);recordingTimer=null}updateRecordClock();$('[data-record-pause]').disabled=true;$('[data-record-resume]').disabled=false;setRecordStatus('Recording paused.')}
function resumeRecording(){if(!mediaRecorder||mediaRecorder.state!=='paused')return;mediaRecorder.resume();recordingStartedAt=Date.now();recordingTimer=setInterval(updateRecordClock,250);$('[data-record-pause]').disabled=false;$('[data-record-resume]').disabled=true;setRecordStatus('Recording…')}
function stopRecording(){if(mediaRecorder&&mediaRecorder.state!=='inactive'){if(mediaRecorder.state==='recording')recordingElapsed+=Date.now()-recordingStartedAt;mediaRecorder.stop();setRecordStatus('Finishing recording…')}}
async function saveRecording(){
 const podcastId=$('[data-record-show]')?.value,title=$('[data-record-title]')?.value.trim(),season=Number($('[data-record-season]')?.value||1),number=$('[data-record-number]')?.value,description=$('[data-record-description]')?.value.trim()||'';
 if(!recordingBlob?.size)throw Error('Record and stop an episode before saving.');
 if(!podcastId||!shows.some(s=>s.id===podcastId))throw Error('Choose one of your shows.');
 if(!title)throw Error('Enter an episode title.');
 if(!Number.isInteger(season)||season<0)throw Error('Season must be zero or higher.');
 const button=$('[data-record-save]');if(button)button.disabled=true;
 const ext=recordingBlob.type.includes('mp4')?'m4a':'webm',path=user.id+'/'+podcastId+'/'+crypto.randomUUID()+'-recording.'+ext;
 try{
  setRecordStatus('Uploading your recording…');
  const up=await db().storage.from('crowrules-podcast-published').upload(path,recordingBlob,{contentType:recordingBlob.type||'audio/webm',upsert:false});if(up.error)throw up.error;
  const audioUrl=db().storage.from('crowrules-podcast-published').getPublicUrl(path).data.publicUrl;
  const row={podcast_id:podcastId,title,slug:slug(title)+'-'+crypto.randomUUID().slice(0,6),description,season_number:season,episode_number:number?Number(number):null,audio_url:audioUrl,status:'draft',is_published:false,is_active:true,access_level:'free'};
  const {error}=await db().from('podcast_episodes').insert(row);
  if(error){await db().storage.from('crowrules-podcast-published').remove([path]);throw error}
  recordingBlob=null;recordingChunks=[];if(recordingUrl){URL.revokeObjectURL(recordingUrl);recordingUrl=null}
  await studio();msg($('[data-studio-message]'),'Recording saved as a new episode draft. It is now in this show’s episode list. Publish it when you are ready.');
 }catch(e){if(button)button.disabled=false;setRecordStatus(e.message,true);throw e}
}

async function showsPage(){const host=$('[data-show-directory]');if(!host)return;try{await loadShows();host.innerHTML=shows.length?'<div class="show-grid">'+shows.map(showCard).join('')+'</div>':'<div class="empty">No published shows yet.</div>'}catch(e){host.textContent=e.message}}
async function episodesPage(){const host=$('[data-episode-directory]');if(!host)return;try{const {data,error}=await db().from('podcast_episodes').select('id,podcast_id,title,description,audio_url,youtube_video_id,published_at,duration_seconds,season_number,episode_number').eq('status','published').eq('is_published',true).eq('is_active',true).order('published_at',{ascending:false}).limit(60);if(error)throw error;const ids=[...new Set((data||[]).map(x=>x.podcast_id))];let names={};if(ids.length){const q=await db().from('podcasts').select('id,title').in('id',ids);if(q.error)throw q.error;(q.data||[]).forEach(s=>names[s.id]=s.title)}host.innerHTML=data?.length?data.map(e=>'<div class="episode-row"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p><a href="'+urlFor('show',e.podcast_id)+'">'+esc(names[e.podcast_id]||'CrowRules Podcasting')+'</a> · Season '+esc(e.season_number??1)+(e.episode_number?' · Episode '+esc(e.episode_number):'')+'</p><p>'+esc(e.description||'')+'</p></div><a class="btn secondary" href="'+urlFor('episode',e.id)+'">Open episode</a>'+(e.audio_url?'<button class="secondary" data-preview="'+esc(e.audio_url)+'">Play</button>':'')+'</div>').join(''):'<div class="empty">No published episodes yet.</div>'}catch(e){host.textContent=e.message}}

async function rankingsPage(){
 const host=$('[data-rankings]');if(!host)return;
 try{
  const [sr,er]=await Promise.all([
   db().from('podcasts').select('id,title,category,total_plays').eq('status','published').order('total_plays',{ascending:false,nullsFirst:false}).limit(25),
   db().from('podcast_episodes').select('id,podcast_id,title,season_number,episode_number,total_plays,play_count,published_at').eq('status','published').eq('is_published',true).eq('is_active',true).order('total_plays',{ascending:false,nullsFirst:false}).order('play_count',{ascending:false,nullsFirst:false}).limit(25)
  ]);
  if(sr.error)throw sr.error;if(er.error)throw er.error;
  const showRows=sr.data||[],episodeRows=er.data||[],ids=[...new Set(episodeRows.map(e=>e.podcast_id))];let names={};
  if(ids.length){const q=await db().from('podcasts').select('id,title').in('id',ids).eq('status','published');if(q.error)throw q.error;(q.data||[]).forEach(s=>names[s.id]=s.title)}
  const fmt=n=>Number(n||0).toLocaleString();
  const list=(rows,kind)=>rows.length?rows.map((r,i)=>'<article class="ranking-row"><div class="ranking-position">'+(i+1)+'</div><div class="ranking-info"><b>'+(kind==='show'?'<a href="'+urlFor('show',r.id)+'">'+esc(r.title)+'</a>':'<a href="'+urlFor('episode',r.id)+'">'+esc(r.title)+'</a>')+'</b><p>'+(kind==='show'?esc(r.category||'Podcast'):esc(names[r.podcast_id]||'Podcast')+' · Season '+esc(r.season_number??1)+' · Episode '+esc(r.episode_number||'—'))+'</p></div><div class="ranking-plays"><b>'+fmt(r.total_plays??r.play_count)+'</b><span>plays</span></div></article>').join(''):'<div class="empty">No published entries yet.</div>';
  host.innerHTML='<div class="rankings-note"><b>All-time rankings</b><p>Rankings use the platform’s recorded play totals for published shows and episodes. Entries with equal totals share the same play count; the displayed order is the current database order.</p></div><section class="panel ranking-section"><div class="row"><div><div class="eyebrow">The network</div><h2>Top shows</h2></div><span class="pill">All time</span></div>'+list(showRows,'show')+'</section><section class="panel ranking-section"><div class="row"><div><div class="eyebrow">The episodes</div><h2>Top episodes</h2></div><span class="pill">All time</span></div>'+list(episodeRows,'episode')+'</section>';
 }catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}
}

async function showDetail(){const host=$('[data-show-detail]');if(!host)return;const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose a show from the <a href="'+BASE+'shows/">show directory</a>.</div>';return}
try{const q=await db().from('podcasts').select('id,title,slug,category,description,artwork_url,author_name,website_url,trailer_url,total_plays').eq('id',id).eq('status','published').maybeSingle();if(q.error)throw q.error;if(!q.data)throw Error('This show could not be found or is not published.');const s=q.data;const r=await db().from('podcast_episodes').select('id,title,description,season_number,episode_number,audio_url,youtube_video_id,published_at,duration_seconds').eq('podcast_id',id).eq('status','published').eq('is_published',true).eq('is_active',true).order('season_number',{ascending:false}).order('episode_number',{ascending:true}).order('published_at',{ascending:false});if(r.error)throw r.error;const eps=r.data||[];const seasons=[...new Set(eps.map(e=>e.season_number??1))].sort((a,b)=>b-a);
host.innerHTML='<section class="show-hero">'+(s.artwork_url?'<img class="show-cover" src="'+esc(s.artwork_url)+'" alt="'+esc(s.title)+' artwork">':'<div class="show-cover art">CR</div>')+'<div><div class="eyebrow">'+esc(s.category||'Podcast')+'</div><h1>'+esc(s.title)+'</h1><p>'+esc(s.description||'')+'</p>'+(s.author_name?'<p class="small">Hosted by '+esc(s.author_name)+'</p>':'')+(s.website_url?'<a href="'+esc(s.website_url)+'" target="_blank" rel="noopener">Show website</a>':'')+'</div></section><div class="row section-head"><div><div class="eyebrow">The archive</div><h2>Seasons & episodes</h2></div><span class="pill">'+eps.length+' episodes</span></div>'+(seasons.length?seasons.map(n=>'<section class="season-block"><h2>Season '+(n===0?'Specials':esc(n))+'</h2>'+eps.filter(e=>(e.season_number??1)===n).map(episodeRow).join('')+'</section>').join(''):'<div class="empty">Episodes for this show are coming soon.</div>');
}catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}}
function episodeRow(e){return '<article class="episode-row"><div class="art">♫</div><div class="row-main"><b>'+esc(e.title)+'</b><p>Episode '+esc(e.episode_number||'—')+' · '+(e.published_at?new Date(e.published_at).toLocaleDateString():'')+(e.youtube_video_id?' · Video':'')+'</p><p>'+esc(e.description||'')+'</p></div><a class="btn secondary" href="'+urlFor('episode',e.id)+'">View episode</a></article>'}
async function episodeDetail(){const host=$('[data-episode-detail]');if(!host)return;const id=new URLSearchParams(location.search).get('id');if(!id){host.innerHTML='<div class="empty">Choose an episode from the <a href="'+BASE+'episodes/">episode directory</a>.</div>';return}
try{const q=await db().from('podcast_episodes').select('id,podcast_id,title,description,season_number,episode_number,audio_url,video_url,youtube_video_id,published_at,duration_seconds,show_notes,transcript').eq('id',id).eq('status','published').eq('is_published',true).eq('is_active',true).maybeSingle();if(q.error)throw q.error;if(!q.data)throw Error('This episode could not be found or is not published.');const e=q.data;const s=await db().from('podcasts').select('id,title').eq('id',e.podcast_id).eq('status','published').maybeSingle();if(s.error)throw s.error;const title=s.data?.title||'CrowRules Podcasting';
host.innerHTML='<div class="eyebrow"><a href="'+urlFor('show',e.podcast_id)+'">'+esc(title)+'</a> · Season '+esc(e.season_number??1)+' · Episode '+esc(e.episode_number||'—')+'</div><h1 class="detail-title">'+esc(e.title)+'</h1><p class="muted">'+(e.published_at?new Date(e.published_at).toLocaleDateString():'')+'</p>'+(e.youtube_video_id?videoEmbed(e.youtube_video_id):'')+(e.audio_url?'<div class="panel episode-audio"><div class="eyebrow">Listen to the episode</div><audio controls preload="metadata" src="'+esc(e.audio_url)+'"></audio></div>':'')+'<section class="panel episode-description"><h2>About this episode</h2><p>'+esc(e.description||'')+'</p>'+(e.show_notes?'<h3>Show notes</h3><p>'+esc(e.show_notes)+'</p>':'')+'</section><p><a class="btn secondary" href="'+urlFor('show',e.podcast_id)+'">Back to '+esc(title)+'</a></p>';
}catch(e){host.innerHTML='<div class="empty">'+esc(e.message)+'</div>'}}
document.addEventListener('submit',async e=>{const f=e.target;if(f.matches('[data-create-show]')||f.matches('[data-create-episode]')||f.matches('[data-edit-episode-form]')){e.preventDefault();const b=$('button.primary',f);if(b)b.disabled=true;try{if(f.matches('[data-create-show]'))await createShow(f);else if(f.matches('[data-create-episode]'))await createEpisode(f);else await saveEpisodeEdit(f)}catch(err){msg($('[data-show-message]',f)||$('[data-episode-message]',f)||$('[data-edit-message]',f),err.message,true)}finally{if(b&&document.contains(b))b.disabled=false}}});
document.addEventListener('click',async e=>{
 const social=e.target.closest('[data-oauth]');if(social){const provider=social.dataset.oauth;const role=$('#signup-role')?.value||'Listener';try{document.querySelectorAll('[data-oauth]').forEach(b=>b.disabled=true);sessionStorage.setItem('cr_oauth_signup_role',role);const {error}=await db().auth.signInWithOAuth({provider,options:{redirectTo:location.origin+BASE+'auth/',...(provider==='azure'?{scopes:'email'}:{})}});if(error)throw error}catch(x){sessionStorage.removeItem('cr_oauth_signup_role');document.querySelectorAll('[data-oauth]').forEach(b=>b.disabled=false);msg($('[data-auth-message]'),x.message,true)}return}
 const l=e.target.closest('[data-login],[data-signup]');if(l){const email=$('#email').value.trim(),password=$('#password').value;try{let r;if(l.hasAttribute('data-login'))r=await db().auth.signInWithPassword({email,password});else{const role=$('#signup-role')?.value||'Listener';r=await db().auth.signUp({email,password,options:{data:{app:'podcasting',signup_role:role,creator_type:'podcasting',display_name:email.split('@')[0]},emailRedirectTo:location.origin+BASE+'auth/'}})}if(r.error)throw r.error;if(r.data.session)location.reload();else msg($('[data-auth-message]'),'Account created. If email confirmation is enabled, confirm your email before signing in.')}catch(x){msg($('[data-auth-message]'),x.message,true)}return}
 if(e.target.closest('[data-signout]')){await db().auth.signOut();location.href=BASE;return}
 const removeEpisode=e.target.closest('[data-delete-episode]');if(removeEpisode){const id=removeEpisode.dataset.deleteEpisode;if(!confirm('Permanently delete this episode? This removes it from the show and public listings. This action cannot be undone.'))return;removeEpisode.disabled=true;try{await deleteEpisode(id)}catch(x){removeEpisode.disabled=false;alert(x.message)}return}
 const edit=e.target.closest('[data-edit-episode]');if(edit){try{await openEpisodeEditor(edit.dataset.editEpisode)}catch(x){alert(x.message)}return}
 if(e.target.closest('[data-close-editor]')){const ed=$('[data-episode-editor]');if(ed)ed.remove();return}
 const ps=e.target.closest('[data-publish-show]');if(ps){try{const {error}=await db().from('podcasts').update({status:'published',published_at:new Date().toISOString()}).eq('id',ps.dataset.publishShow).eq('creator_id',creatorId);if(error)throw error;await studio()}catch(x){alert(x.message)}return}
 const pe=e.target.closest('[data-publish-episode]');if(pe){try{const {data:episode,error:readError}=await db().from('podcast_episodes').select('id,podcast_id').eq('id',pe.dataset.publishEpisode).maybeSingle();if(readError)throw readError;if(!episode)throw Error('Episode not found or you do not have permission to manage it.');const {data:parent,error:parentError}=await db().from('podcasts').select('status').eq('id',episode.podcast_id).maybeSingle();if(parentError)throw parentError;if(parent?.status!=='published')throw Error('Publish this show first, then publish its episodes.');const {error}=await db().from('podcast_episodes').update({status:'published',is_published:true,production_stage:'published',published_at:new Date().toISOString()}).eq('id',pe.dataset.publishEpisode);if(error)throw error;await studio()}catch(x){alert(x.message)}return}
 const rs=e.target.closest('[data-record-start]');if(rs){try{await startRecording()}catch(x){setRecordStatus(x.message,true);alert(x.message)}return}
 const rp=e.target.closest('[data-record-pause]');if(rp){pauseRecording();return}
 const rr=e.target.closest('[data-record-resume]');if(rr){resumeRecording();return}
 const rt=e.target.closest('[data-record-stop]');if(rt){stopRecording();return}
 const rsave=e.target.closest('[data-record-save]');if(rsave){try{await saveRecording()}catch(x){alert(x.message)}return}
 const preview=e.target.closest('[data-preview]');if(preview){const p=$('[data-preview-player]');if(p){p.src=preview.dataset.preview;p.play()}}
});
document.addEventListener('DOMContentLoaded',()=>{header();if(!window.supabase)return;checkConnection();home();authPage();studio();showsPage();episodesPage();rankingsPage();showDetail();episodeDetail()});
})();