(()=>{'use strict';
const $=s=>document.querySelector(s),DB=()=>window.CRDB;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let stories=[],followed=new Set(),listener=null,commentsByProject={},commentNames={},countdownTimer=null,reminderTimers={};
let reminders=new Set();let serverFollows=false;try{reminders=new Set(JSON.parse(localStorage.getItem('cr-ne-reminders')||'[]'))}catch(_){}
try{followed=new Set(JSON.parse(localStorage.getItem('cr-ne-followed')||'[]'))}catch(_){}
function save(){try{localStorage.setItem('cr-ne-followed',JSON.stringify([...followed]))}catch(_){}}
async function syncFollows(){if(!listener)return;const r=await DB().from('neverending_follows').select('project_id').eq('user_id',listener.id);if(!r.error){followed=new Set((r.data||[]).map(x=>x.project_id));serverFollows=true;save()}}
async function toggleFollow(id){if(listener){const exists=followed.has(id);const r=exists?await DB().from('neverending_follows').delete().eq('user_id',listener.id).eq('project_id',id):await DB().from('neverending_follows').insert({user_id:listener.id,project_id:id});if(r.error){const st=$('#nel-status');if(st)st.textContent='Could not update your followed stories: '+r.error.message;return}if(exists)followed.delete(id);else followed.add(id)}else{if(followed.has(id))followed.delete(id);else followed.add(id)}save();render();}
function scheduleReminder(id,iso){reminders.add(id);localStorage.setItem('cr-ne-reminders',JSON.stringify([...reminders]));}
function countdown(iso){
 const ms=new Date(iso).getTime()-Date.now();if(ms<=0)return 'Premiere time has arrived';
 const d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000);
 return (d?d+'d ':'')+h+'h '+m+'m '+s+'s';
}
function renderEvents(){
 const host=$('#nel-event-discussions');if(!host)return;
 const events=[...stories].sort((a,b)=>new Date(a.scheduled_release_at||a.published_at||a.created_at)-new Date(b.scheduled_release_at||b.published_at||b.created_at));
 host.innerHTML=events.length?events.map(s=>{
  const upcoming=s.scheduled_release_at&&new Date(s.scheduled_release_at).getTime()>Date.now();
  const live=s.scheduled_release_at&&!upcoming;
  const comments=commentsByProject[s.id]||[];
  return '<article class="nel-event-card" data-event-project="'+s.id+'"><div class="nel-event-heading">'+(s.coverUrl?'<img src="'+esc(s.coverUrl)+'" alt="">':'')+'<div><span class="cr-pill">'+(upcoming?'UPCOMING PREMIERE':live?'NOW LIVE':'STORY DISCUSSION')+'</span><h3>'+esc(s.title)+'</h3><p>'+esc(s.public_description||s.premise)+'</p>'+(upcoming?'<strong class="nel-countdown" data-release="'+esc(s.scheduled_release_at)+'">'+countdown(s.scheduled_release_at)+'</strong><button type="button" class="nel-remind" data-remind="'+s.id+'">'+(reminders.has(s.id)?'Reminder set ✓':'Remind me')+'</button>':'<span class="nel-event-date">Now available to listen</span>')+'</div></div><div class="nel-comment-list">'+(comments.length?comments.map(c=>'<div class="nel-comment"><b>'+esc(commentNames[c.user_id]||'Podcasting listener')+'</b><p>'+esc(c.body)+'</p><small>'+new Date(c.created_at).toLocaleString()+'</small>'+(listener&&c.user_id===listener.id?'<button type="button" data-delete-comment="'+c.id+'">Delete</button>':'')+'</div>').join(''):'<p class="nel-event-empty">No conversation yet. Start the discussion.</p>')+'</div><form class="nel-comment-form" data-comment-form="'+s.id+'"><textarea name="body" maxlength="1200" rows="2" placeholder="'+(listener?'Share a thought about this story…':'Sign in to join the conversation')+'" '+(listener?'':'disabled')+' required></textarea><button type="submit" '+(listener?'':'disabled')+'>Post comment</button></form></article>';
 }).join(''):'<p class="nel-event-empty">Premiere discussions will appear here as stories are released or scheduled.</p>';
}
async function loadComments(){
 const status=$('#nel-event-status');if(!stories.length){if(status)status.textContent='No public story events yet.';renderEvents();return}
 const ids=stories.map(s=>s.id);
 const {data,error}=await DB().from('neverending_event_comments').select('id,project_id,user_id,body,created_at').in('project_id',ids).order('created_at',{ascending:false}).limit(200);
 if(error){if(status)status.textContent='Discussion is temporarily unavailable: '+error.message;return}
 commentsByProject={};for(const c of data||[])(commentsByProject[c.project_id]??=[]).push(c);
 const users=[...new Set((data||[]).map(c=>c.user_id))];
 if(users.length){const p=await DB().from('podcasting_profiles').select('id,display_name,username').in('id',users);if(!p.error)commentNames=Object.fromEntries((p.data||[]).map(x=>[x.id,x.display_name||x.username||'Podcasting listener']))}
 if(status)status.textContent=(data||[]).length+' listener comments across '+ids.length+' public stories. Sign in to join the conversation.';
 renderEvents();
}
async function postComment(form){
 if(!listener){const s=$('#nel-event-status');if(s)s.textContent='Sign in to CrowRules Podcasting before posting.';return}
 const projectId=form.dataset.commentForm,body=new FormData(form).get('body')?.toString().trim();if(!body)return;
 const button=form.querySelector('button[type=submit]');button.disabled=true;
 const {error}=await DB().from('neverending_event_comments').insert({project_id:projectId,user_id:listener.id,body});
 if(error){const s=$('#nel-event-status');if(s)s.textContent='Comment not posted: '+error.message;button.disabled=false;return}
 form.reset();await loadComments();
}
async function removeComment(id){
 const {error}=await DB().from('neverending_event_comments').delete().eq('id',id);
 if(error){const s=$('#nel-event-status');if(s)s.textContent='Comment could not be deleted: '+error.message;return}
 await loadComments();
}
function updateCountdowns(){document.querySelectorAll('[data-release]').forEach(el=>el.textContent=countdown(el.dataset.release));let crossed=false;for(const story of stories){if(story.scheduled_release_at&&new Date(story.scheduled_release_at).getTime()<=Date.now()&&!story._hasGoneLive){story._hasGoneLive=true;crossed=true}}if(crossed){render();renderEvents()}for(const id of [...reminders]){const story=stories.find(s=>s.id===id);if(story?.scheduled_release_at&&new Date(story.scheduled_release_at).getTime()<=Date.now()){if('Notification'in window&&Notification.permission==='granted')new Notification('NeverEnding premiere is starting',{body:story.title+' is ready to listen.'});reminders.delete(id);localStorage.setItem('cr-ne-reminders',JSON.stringify([...reminders]));renderEvents()}}}
function render(){
 const q=($('#nel-search')?.value||'').toLowerCase().trim(),host=$('#nel-stories');if(!host)return;
 const now=Date.now(),list=stories.filter(s=>(!s.scheduled_release_at||new Date(s.scheduled_release_at).getTime()<=now)&&[s.title,s.public_description,s.premise,s.genre].join(' ').toLowerCase().includes(q));
 const upcoming=stories.filter(s=>s.scheduled_release_at&&new Date(s.scheduled_release_at).getTime()>now&&[s.title,s.public_description,s.premise,s.genre].join(' ').toLowerCase().includes(q)).sort((a,b)=>new Date(a.scheduled_release_at)-new Date(b.scheduled_release_at));
 const upcomingHost=$('#nel-upcoming'),premieres=$('#nel-premieres');
 if(upcomingHost&&premieres){premieres.hidden=!upcoming.length;upcomingHost.innerHTML=upcoming.map(s=>' <article class="nel-upcoming-card"><button class="nel-follow" type="button" data-follow="'+s.id+'" aria-pressed="'+followed.has(s.id)+'">'+(followed.has(s.id)?'Following ✓':'＋ Follow story')+'</button>'+(s.coverUrl?'<img src="'+esc(s.coverUrl)+'" alt="Cover artwork for '+esc(s.title)+'">':'')+'<div><span class="cr-pill">'+esc(s.genre)+'</span><h3>'+esc(s.title)+'</h3><p>'+esc(s.public_description||s.premise)+'</p><strong>'+new Date(s.scheduled_release_at).toLocaleString()+'</strong></div></article>').join('')}
 host.innerHTML=list.length?list.map(s=>'<article class="nel-card"><div class="nel-card-top"><span class="cr-pill">'+esc(s.genre)+'</span><button class="nel-follow" type="button" data-follow="'+s.id+'" aria-pressed="'+followed.has(s.id)+'">'+(followed.has(s.id)?'Following ✓':'＋ Follow story')+'</button></div>'+(s.coverUrl?'<img class="nel-cover" src="'+esc(s.coverUrl)+'" alt="Cover artwork for '+esc(s.title)+'">':'')+'<h3>'+esc(s.title)+'</h3><p>'+esc(s.public_description||s.premise)+'</p><div class="nel-card-meta">'+Number(s.segment_count||0)+' published contribution(s) · '+Math.round((s.total_duration_seconds||0)/60)+' min · '+esc(s.status)+'</div>'+(s.audioUrl?'<audio class="nel-audio" controls preload="none" src="'+esc(s.audioUrl)+'"></audio><div class="nel-version">Continuous master · version '+s.version+'</div>':'<div class="nel-listen-empty">The first approved master is being prepared. Check back soon.</div>')+'<div class="nel-credits"><strong>VOICES IN THIS STORY</strong><div class="nel-credit-pills">'+(s.creators.length?s.creators.map(c=>'<a href="../profile/?id='+encodeURIComponent(c.id)+'">'+esc(c.name)+'</a>').join(''):'<span>Creator credits will appear after the first published contribution.</span>')+'</div></div></article>').join(''):'<div class="nel-listen-empty">No public stories match that search.</div>';
}
let awardRows=[];
const awardLabels={voice_of_month:'Voice of the Month',story_of_month:'Story of the Month',ensemble_of_month:'Ensemble of the Month'};
function fillAwardCreators(){const project=$('#nel-award-project')?.value,story=stories.find(s=>s.id===project),sel=$('#nel-award-creator');if(!sel)return;sel.innerHTML='<option value="">Choose a creator</option>'+(story?.creators||[]).map(c=>'<option value="'+c.id+'">'+esc(c.name)+'</option>').join('')}
function renderAwards(){
 const current=$('#nel-award-current'),history=$('#nel-award-history');if(!current||!history)return;
 const now=new Date(),period=new Date(now.getFullYear(),now.getMonth(),1).toISOString().slice(0,10),active=awardRows.filter(x=>x.period_start===period);
 current.innerHTML=active.length?active.map(n=>'<article class="nel-award-card"><span class="cr-pill">'+esc(awardLabels[n.category]||n.category)+'</span><h3>'+esc(n.project_title)+'</h3><p>Creator: <a href="../profile/?id='+encodeURIComponent(n.nominee_id)+'">'+esc(n.nominee_name)+'</a></p><strong>'+Number(n.vote_count)+' community vote(s)</strong><button type="button" data-award-vote="'+n.id+'">Vote for this nominee</button></article>').join(''):'<div class="nel-award-empty">No nominations yet this month. Sign in and nominate a creator from a public story.</div>';
 const past=awardRows.filter(x=>x.period_start<period),groups=new Map();for(const n of past){const k=n.period_start+'|'+n.category,g=groups.get(k)||[];g.push(n);groups.set(k,g)}
 const winners=[];for(const items of groups.values()){const max=Math.max(...items.map(x=>Number(x.vote_count)||0));if(max>0)winners.push(...items.filter(x=>Number(x.vote_count)===max))}
 winners.sort((a,b)=>b.period_start.localeCompare(a.period_start));
 const years=[...new Set(winners.map(n=>n.period_start.slice(0,4)))];history.innerHTML=years.length?years.map(year=>'<section class="nel-award-year"><h4>'+year+' Hall of Honors</h4><div class="nel-award-grid">'+winners.filter(n=>n.period_start.startsWith(year)).map(n=>'<article class="nel-award-card"><span class="cr-pill">'+esc(awardLabels[n.category])+'</span><h3>'+new Date(n.period_start+'T12:00:00').toLocaleDateString(undefined,{month:'long',year:'numeric'})+'</h3><p>'+esc(n.project_title)+'</p><strong>🏆 '+esc(n.nominee_name)+'</strong><small>'+Number(n.vote_count)+' vote(s)</small></article>').join('')+'</div></section>').join(''):'<div class="nel-award-empty">Past monthly award winners will be preserved here after the first voting month closes.</div>';
}
async function loadAwards(){
 const status=$('#nel-award-status');if(!status)return;
 const {data,error}=await DB().from('neverending_award_nominations').select('id,period_start,category,project_id,nominee_id,vote_count').order('period_start',{ascending:false}).order('vote_count',{ascending:false}).limit(500);
 if(error){status.textContent='Monthly awards are temporarily unavailable: '+error.message;return}
 awardRows=data||[];const pids=[...new Set(awardRows.map(x=>x.project_id))],uids=[...new Set(awardRows.map(x=>x.nominee_id))];
 const [pr,us]=await Promise.all([pids.length?DB().from('neverending_projects').select('id,title').in('id',pids):Promise.resolve({data:[]}),uids.length?DB().from('podcasting_profiles').select('id,display_name,username').in('id',uids):Promise.resolve({data:[]})]);
 const pm=new Map((pr.data||[]).map(x=>[x.id,x.title])),um=new Map((us.data||[]).map(x=>[x.id,x.display_name||x.username||'Creator']));
 awardRows=awardRows.map(x=>({...x,project_title:pm.get(x.project_id)||'NeverEnding story',nominee_name:um.get(x.nominee_id)||'Creator'}));
 const psel=$('#nel-award-project');if(psel){const opts=stories.filter(s=>s.creators.length);psel.innerHTML='<option value="">Choose a story</option>'+opts.map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join('');fillAwardCreators()}
 const form=$('#nel-award-nominate');if(form){form.hidden=!listener;form.querySelector('button').disabled=!listener}
 status.textContent=listener?'Nominate a creator or cast one vote in each award category this month.':'Sign in to nominate creators and vote. Awards and past winners are public.';
 renderAwards();
}
let activeChallenge=null,challengeEntries=[];
async function loadChallengeSegments(){
 const project=$('#nel-challenge-project')?.value,sel=$('#nel-challenge-segment');if(!sel)return;
 sel.innerHTML='<option value="">Loading your contributions…</option>';if(!listener||!project){sel.innerHTML='<option value="">Choose a story first</option>';return}
 const {data,error}=await DB().from('neverending_segments').select('id,title,segment_number').eq('project_id',project).eq('creator_id',listener.id).eq('status','published').order('segment_number',{ascending:false});
 sel.innerHTML=error?'<option value="">Could not load contributions</option>':(data?.length?'<option value="">Choose your contribution</option>'+data.map(s=>'<option value="'+s.id+'">#'+s.segment_number+' · '+esc(s.title||'Untitled contribution')+'</option>').join(''):'<option value="">No published contributions in this story yet</option>');
}
async function loadChallenges(){
 const prompt=$('#nel-challenge-prompt'),status=$('#nel-challenge-status'),form=$('#nel-challenge-entry'),list=$('#nel-challenge-entries');if(!prompt)return;
 const period=new Date(),periodStart=new Date(period.getFullYear(),period.getMonth(),1).toISOString().slice(0,10);
 const {data,error}=await DB().from('neverending_creator_challenges').select('id,title,prompt,challenge_type,reward_description,status,period_start').eq('period_start',periodStart).in('status',['active','closed']).maybeSingle();
 if(error){prompt.textContent='The creator challenge is temporarily unavailable.';if(status)status.textContent=error.message;return}
 activeChallenge=data||null;
 if(!activeChallenge){prompt.innerHTML='<h3>Next challenge coming soon</h3><p>A new creative prompt will appear here at the start of the next challenge month.</p>';if(form)form.hidden=true;return}
 prompt.innerHTML='<span class="cr-pill">'+(activeChallenge.challenge_type==='collaborative'?'COLLABORATIVE STORY':'SOLO CREATION')+'</span><h3>'+esc(activeChallenge.title)+'</h3><p>'+esc(activeChallenge.prompt)+'</p><small>'+esc(activeChallenge.reward_description)+'</small>';
 const {data:entries,error:entryError}=await DB().from('neverending_challenge_entries').select('id,creator_id,project_id,segment_id,created_at').eq('challenge_id',activeChallenge.id).order('created_at',{ascending:true});
 challengeEntries=entries||[];
 const ids=[...new Set(challengeEntries.map(e=>e.creator_id))],pids=[...new Set(challengeEntries.map(e=>e.project_id))];
 const [profiles,projects]=await Promise.all([ids.length?DB().from('podcasting_profiles').select('id,display_name,username').in('id',ids):Promise.resolve({data:[]}),pids.length?DB().from('neverending_projects').select('id,title').in('id',pids):Promise.resolve({data:[]})]);
 const names=new Map((profiles.data||[]).map(x=>[x.id,x.display_name||x.username||'Creator'])),titles=new Map((projects.data||[]).map(x=>[x.id,x.title]));
 list.innerHTML=challengeEntries.length?challengeEntries.map(e=>'<article class="nel-challenge-entry"><strong>'+esc(names.get(e.creator_id)||'Creator')+'</strong><small>'+esc(titles.get(e.project_id)||'Public story')+'</small><small>Verified published contribution</small></article>').join(''):'<p class="nel-award-empty">Be the first creator to take on this month’s prompt.</p>';
 const projectSel=$('#nel-challenge-project');if(projectSel){projectSel.innerHTML='<option value="">Choose a story</option>'+stories.filter(s=>s.creators.some(c=>c.id===listener?.id)).map(s=>'<option value="'+s.id+'">'+esc(s.title)+'</option>').join('')}
 const already=challengeEntries.some(e=>e.creator_id===listener?.id);
 if(form){form.hidden=!listener||already||activeChallenge.status!=='active';form.querySelector('button').disabled=!listener||already||activeChallenge.status!=='active'}
 if(status)status.textContent=already?'You have already joined this month’s challenge. Your entry is recorded.':listener?'Select one of your published contributions to enter the challenge.':'Sign in to join with a published contribution.';
 await loadChallengeSegments();
}
async function loadHallOfFame(){
 const host=$('#nel-hall-of-fame');if(!host)return;
 const {data,error}=await DB().rpc('neverending_hall_of_fame',{p_limit:12});
 if(error){host.innerHTML='<p class="nel-event-empty">Creator rankings are temporarily unavailable.</p>';return}
 if(!data?.length){host.innerHTML='<p class="nel-event-empty">The Hall of Fame will grow as creators publish public NeverEnding contributions.</p>';return}
 host.innerHTML=data.map(c=>'<article class="nel-hof-card"><div class="nel-hof-rank">#'+Number(c.rank_position)+'</div>'+(c.avatar_url?'<img src="'+esc(c.avatar_url)+'" alt="">':'<div class="nel-hof-avatar">'+esc((c.display_name||'C').slice(0,1).toUpperCase())+'</div>')+'<div class="nel-hof-info"><a href="../profile/?id='+encodeURIComponent(c.user_id)+'">'+esc(c.display_name)+'</a><p>@'+esc(c.username||'creator')+'</p><strong>'+Number(c.contribution_count)+' published voices</strong><small>'+Number(c.story_count)+' stories · '+Number(c.total_minutes)+' minutes</small></div></article>').join('');
}
async function load(){
 const status=$('#nel-status');if(!DB()){status.textContent='Podcasting database is unavailable. Refresh and try again.';return}
 const {data,error}=await DB().from('neverending_projects').select('id,title,premise,public_description,cover_image_path,genre,status,segment_count,total_duration_seconds,updated_at,scheduled_release_at').eq('visibility','public').in('status',['active','completed']).order('updated_at',{ascending:false}).limit(60);
 if(error){status.textContent='Public stories could not be loaded: '+error.message;return}
 stories=await Promise.all((data||[]).map(async p=>{
  const [v,seg]=await Promise.all([
   DB().from('neverending_versions').select('version_number,master_audio_path,duration_seconds').eq('project_id',p.id).eq('assembly_status','published').order('version_number',{ascending:false}).limit(1).maybeSingle(),
   DB().from('neverending_segments').select('creator_id').eq('project_id',p.id).eq('status','published')
  ]);
  let audioUrl='',version=0;
  if(v.data?.master_audio_path){const publicFile=DB().storage.from('neverending-public-masters').getPublicUrl(v.data.master_audio_path);audioUrl=publicFile.data?.publicUrl||'';version=v.data.version_number||0}
  const ids=[...new Set((seg.data||[]).map(x=>x.creator_id).filter(Boolean))];let names=[];
  if(ids.length){const prof=await DB().from('podcasting_profiles').select('id,display_name,username').in('id',ids);if(!prof.error)names=(prof.data||[]).map(x=>({id:x.id,name:x.display_name||x.username||'Podcasting creator'}))}
  const coverUrl=p.cover_image_path?DB().storage.from('neverending-artwork').getPublicUrl(p.cover_image_path).data?.publicUrl||'':'';
  return {...p,audioUrl,coverUrl,version,creators:names};
 }));
 const released=stories.filter(s=>!s.scheduled_release_at||new Date(s.scheduled_release_at).getTime()<=Date.now()).length,upcomingCount=stories.length-released;status.textContent=released+' released '+(released===1?'story':'stories')+' available'+(upcomingCount?' · '+upcomingCount+' upcoming premiere(s)':'')+'. Follow a story to save it on this device.';
 render();await loadComments();await loadHallOfFame();await loadAwards();await loadChallenges();
}
document.addEventListener('DOMContentLoaded',()=>{
 const nav=$('[data-header] nav');if(nav&&listener){const profileLink=document.createElement('a');profileLink.href='../profile/';profileLink.textContent='My Nest';nav.appendChild(profileLink)}if(nav&&!nav.querySelector('a[href*="/neverending/listen/"]')){const a=document.createElement('a');a.href='./';a.textContent='Listen';nav.appendChild(a)}
 $('#nel-search')?.addEventListener('input',render);
 $('#nel-award-project')?.addEventListener('change',fillAwardCreators);\n $('#nel-challenge-project')?.addEventListener('change',loadChallengeSegments);\n $('#nel-challenge-entry')?.addEventListener('submit',async e=>{e.preventDefault();if(!listener||!activeChallenge)return;const f=e.currentTarget,fd=new FormData(f),status=$('#nel-challenge-status'),button=f.querySelector('button');button.disabled=true;const {error}=await DB().from('neverending_challenge_entries').insert({challenge_id:activeChallenge.id,creator_id:listener.id,project_id:fd.get('project_id'),segment_id:fd.get('segment_id')});if(error){status.textContent=error.code==='23505'?'You have already entered this challenge, or that contribution is already entered.':'Challenge entry failed: '+error.message;button.disabled=false;return}status.textContent='Challenge entry verified! Your participation badge has been awarded.';await loadChallenges()});
 $('#nel-award-nominate')?.addEventListener('submit',async e=>{e.preventDefault();if(!listener)return;const f=e.currentTarget,fd=new FormData(f),status=$('#nel-award-status'),now=new Date(),periodStart=new Date(now.getFullYear(),now.getMonth(),1).toISOString().slice(0,10);const {error}=await DB().from('neverending_award_nominations').insert({period_start:periodStart,category:fd.get('category'),project_id:fd.get('project_id'),nominee_id:fd.get('nominee_id'),nominated_by:listener.id});if(error){status.textContent=error.code==='23505'?'That creator is already nominated in this category for this story.':'Nomination failed: '+error.message;return}status.textContent='Nomination submitted. Thank you for recognizing a creator.';await loadAwards()});
 $('#nel-award-current')?.addEventListener('click',async e=>{const b=e.target.closest('[data-award-vote]');if(!b)return;if(!listener){$('#nel-award-status').textContent='Sign in before voting.';return}b.disabled=true;const now=new Date(),periodStart=new Date(now.getFullYear(),now.getMonth(),1).toISOString().slice(0,10),row=awardRows.find(x=>x.id===b.dataset.awardVote);const {error}=await DB().from('neverending_award_votes').insert({nomination_id:row.id,voter_id:listener.id,period_start:periodStart,category:row.category});if(error){$('#nel-award-status').textContent=error.code==='23505'?'You have already voted in this award category this month.':'Vote not recorded: '+error.message;b.disabled=false;return}$('#nel-award-status').textContent='Your vote has been counted. Thank you!';await loadAwards()});
 $('#nel-event-discussions')?.addEventListener('submit',e=>{const form=e.target.closest('[data-comment-form]');if(form){e.preventDefault();postComment(form)}});
 $('#nel-event-discussions')?.addEventListener('click',e=>{
  const del=e.target.closest('[data-delete-comment]');if(del){removeComment(del.dataset.deleteComment);return}
  const remind=e.target.closest('[data-remind]');if(remind){const story=stories.find(s=>s.id===remind.dataset.remind);if(!story)return;
   if(!('Notification'in window)){const st=$('#nel-event-status');if(st)st.textContent='This browser does not support notifications.';return}
   Notification.requestPermission().then(permission=>{if(permission!=='granted'){const st=$('#nel-event-status');if(st)st.textContent='Allow browser notifications to set a premiere reminder.';return}
    reminders.add(story.id);localStorage.setItem('cr-ne-reminders',JSON.stringify([...reminders]));scheduleReminder(story.id,story.scheduled_release_at);render();const st=$('#nel-event-status');if(st)st.textContent='Reminder set on this device. Keep this page open for the scheduled notification.';
   });
  }
 });
 document.querySelector('.nel-library')?.addEventListener('click',e=>{const b=e.target.closest('[data-follow]');if(!b)return;const id=b.dataset.follow;toggleFollow(id)});
 (async()=>{const auth=await DB()?.auth.getUser();listener=auth?.data?.user||null;await syncFollows();await load();DB().channel('nel-public-premiere-comments').on('postgres_changes',{event:'*',schema:'public',table:'neverending_event_comments'},()=>loadComments()).subscribe();if(countdownTimer)clearInterval(countdownTimer);countdownTimer=setInterval(updateCountdowns,1000);updateCountdowns()})();
});
})();