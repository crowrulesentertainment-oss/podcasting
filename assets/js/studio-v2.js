(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
function enhance(root){
 const ledger=$('.cr-studio-ledger',root),record=$('.recording-panel',root),forms=$$('.grid',root).find(g=>g.querySelector('[data-create-show]')&&g.querySelector('[data-create-episode]'));
 if(!ledger||!record||!forms)return;
 if(!$('.cr-studio-v2-dashboard',root)){
  const dash=document.createElement('section');dash.className='cr-studio-v2-dashboard';
  dash.innerHTML='<div class="cr-studio-v2-heading"><div><span class="eyebrow">CREATOR STUDIO 2.0</span><h2>Production command</h2><p>One workspace from first take to published release.</p></div><span class="cr-studio-v2-live"><i></i> WORKSPACE READY</span></div><div class="cr-studio-v2-shortcuts"><a href="#studio-recording-booth"><b>01</b><span><strong>Record</strong><small>Capture audio or video</small></span></a><a href="#studio-upload-episode"><b>02</b><span><strong>Release</strong><small>Upload or add YouTube</small></span></a><a href="#studio-create-show"><b>03</b><span><strong>Build a show</strong><small>Manage your podcast identity</small></span></a><a href="#studio-production-ledger"><b>04</b><span><strong>Organize</strong><small>Find and edit your catalog</small></span></a></div>';
  const hero=$('.studio-cinematic-hero',root);(hero||record).insertAdjacentElement('afterend',dash);
 }
 if(!$('.cr-studio-v2-filters',ledger)){
  const filters=document.createElement('div');filters.className='cr-studio-v2-filters';
  const options=$$('.cr-studio-show-card',ledger).map(card=>'<option value="'+card.dataset.showId+'">'+($('.row-main b',card)?.textContent||'Show')+'</option>').join('');
  filters.innerHTML='<label>Content type<select data-v2-kind><option value="all">All content</option><option value="show">Shows only</option><option value="episode">Episodes only</option><option value="published">Published</option><option value="draft">Drafts</option></select></label><label>Show<select data-v2-show><option value="all">All shows</option>'+options+'</select></label><label>Episode order<select data-v2-sort><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option><option value="season">Season first</option></select></label><span data-v2-count aria-live="polite"></span>';
  const h=$('h2',ledger);if(h)h.insertAdjacentElement('afterend',filters);else ledger.prepend(filters);
 }
 const items=$$('[data-creator-item]',ledger);
 items.forEach(item=>{
  item.dataset.kind=item.dataset.kind||(item.classList.contains('show-row')?'show':'episode');
  if(!$('.cr-studio-v2-status',item)){
   const pill=document.createElement('span');pill.className='cr-studio-v2-status';
   const published=item.dataset.kind==='show'?item.dataset.status==='published':item.dataset.published==='true';
   pill.textContent=published?'Published':(item.dataset.kind==='show'?'Draft show':(item.dataset.status||'Draft').split('_').join(' '));
   const actions=$('.cr-studio-card-actions',item);(actions||item).insertAdjacentElement('beforebegin',pill);
  }
 });
 if(!$('.cr-studio-v2-monitor',record)){
  const panel=document.createElement('div');panel.className='cr-studio-v2-monitor';
  panel.innerHTML='<div class="cr-studio-v2-monitor-head"><div><span class="eyebrow">RECORDING SESSION</span><strong data-v2-rec-state>Standby</strong></div><span data-v2-rec-dot class="cr-studio-v2-dot"></span></div><div class="cr-studio-v2-checks"><span data-v2-check-show>Choose a show</span><span data-v2-check-title>Add an episode title</span><span data-v2-check-browser>Checking browser support…</span></div><p data-v2-rec-hint>Complete the details above. Your microphone or camera is requested only when you start recording.</p>';
  const clock=$('[data-record-clock]',record);(clock||$('.recording-actions',record)||record).insertAdjacentElement('beforebegin',panel);
 }
 const recordForm=$('.recording-panel',root);
  if(recordForm&&!$('[data-record-publish-status]',recordForm)){
   const desc=$('[data-record-description]',recordForm)?.closest('.field');
   if(desc)desc.insertAdjacentHTML('afterend','<div class="field cr-publish-choice"><label for="cr-record-publish-status">Publishing choice</label><select id="cr-record-publish-status" data-record-publish-status><option value="draft" selected>Save as draft · only you can see it</option><option value="published">Publish now · make it available to listeners</option></select><p class="small">Draft is selected by default. Publishing is never automatic.</p></div>');
  }
  const epForm=$('[data-create-episode]',forms);
  if(epForm&&!$('[name="publish_status"]',epForm)){
   const title=$('[name="title"]',epForm)?.closest('.field');
   if(title)title.insertAdjacentHTML('afterend','<div class="field cr-publish-choice"><label for="cr-episode-publish-status">Publishing choice</label><select id="cr-episode-publish-status" name="publish_status"><option value="draft" selected>Save as draft · only you can see it</option><option value="published">Publish now · make it available to listeners</option></select><p class="small">Draft is selected by default. Publishing is never automatic.</p></div>');
  }
 if(epForm&&!$('.cr-studio-v2-release-check',epForm)){
  const panel=document.createElement('div');panel.className='cr-studio-v2-release-check';
  panel.innerHTML='<div><span class="eyebrow">RELEASE READINESS</span><strong data-v2-release-state>Complete release details</strong></div><ul><li data-v2-release-show>Choose a show</li><li data-v2-release-title>Add an episode title</li><li data-v2-release-media>Add an audio, video or YouTube source</li></ul><p>Submitting this form publishes the episode to the selected show. Review your details before creating the release.</p>';
  const button=$('button[type="submit"],button:not([type])',epForm);(button||epForm.lastElementChild).insertAdjacentElement('beforebegin',panel);
 }
 wire(root);
}
function applyFilters(root){
 const ledger=$('.cr-studio-ledger',root);if(!ledger)return;
 const kind=$('[data-v2-kind]',ledger)?.value||'all',show=$('[data-v2-show]',ledger)?.value||'all',sort=$('[data-v2-sort]',ledger)?.value||'newest';
 const query=($('[data-creator-search]',root)?.value||'').trim().toLowerCase();let shown=0;
 const items=$$('[data-creator-item]',ledger);
 items.forEach(item=>{
  const isShow=item.dataset.kind==='show',published=isShow?item.dataset.status==='published':item.dataset.published==='true';
  const matchKind=kind==='all'||kind===item.dataset.kind||(kind==='published'&&published)||(kind==='draft'&&!published);
  const matchShow=show==='all'||item.dataset.showId===show;
  const matchSearch=!query||(item.dataset.searchText||item.textContent).toLowerCase().includes(query);
  item.hidden=!(matchKind&&matchShow&&matchSearch);if(!item.hidden)shown++;
 });
 const episodes=items.filter(x=>x.dataset.kind==='episode');
 episodes.sort((a,b)=>{
  if(sort==='title')return ($('.row-main b',a)?.textContent||'').localeCompare($('.row-main b',b)?.textContent||'');
  if(sort==='season')return Number(b.dataset.season||0)-Number(a.dataset.season||0);
  const da=Date.parse(a.dataset.createdAt||'')||0,db=Date.parse(b.dataset.createdAt||'')||0;
  return sort==='oldest'?da-db:db-da;
 });
 episodes.forEach(x=>ledger.appendChild(x));
 const count=$('[data-v2-count]',ledger);if(count)count.textContent=shown+' of '+items.length+' items';
 const old=$('[data-creator-filter-count]',root);if(old)old.textContent=shown+' matching production item'+(shown===1?'':'s');
}
function wire(root){
 const ledger=$('.cr-studio-ledger',root);
 if(ledger&&!ledger.dataset.v2FilterWired){
  ledger.dataset.v2FilterWired='1';
  ledger.addEventListener('change',e=>{if(e.target.matches('[data-v2-kind],[data-v2-show],[data-v2-sort]'))applyFilters(root)});
  document.addEventListener('input',e=>{if(e.target.matches('[data-creator-search]')&&root.contains(e.target))applyFilters(root)});
  applyFilters(root);
 }
 const record=$('.recording-panel',root);
 if(record&&!record.dataset.v2MonitorWired){
  record.dataset.v2MonitorWired='1';
  const update=()=>{
   const show=$('[data-record-show]',record),title=$('[data-record-title]',record),status=$('[data-record-status]',record),state=$('[data-v2-rec-state]',record),dot=$('[data-v2-rec-dot]',record),hint=$('[data-v2-rec-hint]',record);
   const showOk=!!show?.value,titleOk=!!title?.value.trim(),text=(status?.textContent||'').toLowerCase();
   const live=text.includes('recording is live')||text.includes('recording…')||text.includes('recording your outro'),paused=text.includes('paused'),upload=text.includes('uploading'),preview=!!$('[data-record-preview]',record)?.src||!!$('[data-record-video-preview]',record)?.src;
   const mode=$('[data-record-mode]',record)?.value||'audio',supported=!!navigator.mediaDevices?.getUserMedia&&!!window.MediaRecorder;
   [['[data-v2-check-show]',showOk,'Show selected','Choose a show'],['[data-v2-check-title]',titleOk,'Episode title added','Add an episode title'],['[data-v2-check-browser]',supported,'Browser recording supported','Browser recording unavailable']].forEach(([sel,ok,yes,no])=>{const el=$(sel,record);if(el){el.textContent=ok?yes:no;el.classList.toggle('is-ready',ok)}});
   if(state)state.textContent=upload?'Uploading release':live?'Recording live':paused?'Recording paused':preview?'Preview ready':(showOk&&titleOk?'Ready to record':'Standby');
   if(dot)dot.classList.toggle('is-active',live||upload);
   if(hint)hint.textContent=!supported?'This browser does not support the recording APIs required by the Studio. You can still upload a finished episode below.':!showOk||!titleOk?'Complete the show and title fields before recording.':preview?'Preview your take, then publish it to the selected show.':mode==='video'?'Camera and microphone access will be requested when you start video recording.':'Microphone access will be requested when you start audio recording.';
  };
  const observer=new MutationObserver(update),status=$('[data-record-status]',record);if(status)observer.observe(status,{childList:true,subtree:true,characterData:true});
  record.addEventListener('input',update);record.addEventListener('change',update);update();
 }
 const form=$('[data-create-episode]',root);
 if(form&&!form.dataset.v2ReleaseWired){
  form.dataset.v2ReleaseWired='1';
  const update=()=>{
   const show=$('[name="podcast_id"]',form),title=$('[name="title"]',form),audio=$('[name="audio"]',form),video=$('[name="video"]',form),yt=$('[name="youtube_url"]',form);
   const checks=[['[data-v2-release-show]',!!show?.value],['[data-v2-release-title]',!!title?.value.trim()],['[data-v2-release-media]',!!audio?.files?.length||!!video?.files?.length||!!yt?.value.trim()]];
   let ready=true;checks.forEach(([sel,ok])=>{const el=$(sel,form);if(el){el.classList.toggle('is-ready',ok);el.textContent=(ok?'✓ ':'○ ')+el.textContent.replace(/^[✓○] /,'')}if(!ok)ready=false});
   const label=$('[data-v2-release-state]',form);if(label)label.textContent=ready?'Ready to publish':'Complete release details';
  };
  form.addEventListener('input',update);form.addEventListener('change',update);update();
 }
}
function boot(){const root=$('[data-studio]');if(!root)return;const observer=new MutationObserver(()=>enhance(root));observer.observe(root,{childList:true,subtree:true});enhance(root)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();