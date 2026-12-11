(()=>{'use strict';
const $=s=>document.querySelector(s),DB=()=>window.CRDB;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let stories=[],followed=new Set();
try{followed=new Set(JSON.parse(localStorage.getItem('cr-ne-followed')||'[]'))}catch(_){}
function save(){try{localStorage.setItem('cr-ne-followed',JSON.stringify([...followed]))}catch(_){}}
function render(){
 const q=($('#nel-search')?.value||'').toLowerCase().trim(),host=$('#nel-stories');if(!host)return;
 const now=Date.now(),list=stories.filter(s=>(!s.scheduled_release_at||new Date(s.scheduled_release_at).getTime()<=now)&&[s.title,s.public_description,s.premise,s.genre].join(' ').toLowerCase().includes(q));
 const upcoming=stories.filter(s=>s.scheduled_release_at&&new Date(s.scheduled_release_at).getTime()>now&&[s.title,s.public_description,s.premise,s.genre].join(' ').toLowerCase().includes(q)).sort((a,b)=>new Date(a.scheduled_release_at)-new Date(b.scheduled_release_at));
 const upcomingHost=$('#nel-upcoming'),premieres=$('#nel-premieres');
 if(upcomingHost&&premieres){premieres.hidden=!upcoming.length;upcomingHost.innerHTML=upcoming.map(s=>' <article class="nel-upcoming-card"><button class="nel-follow" type="button" data-follow="'+s.id+'" aria-pressed="'+followed.has(s.id)+'">'+(followed.has(s.id)?'Following ✓':'＋ Follow story')+'</button>'+(s.coverUrl?'<img src="'+esc(s.coverUrl)+'" alt="Cover artwork for '+esc(s.title)+'">':'')+'<div><span class="cr-pill">'+esc(s.genre)+'</span><h3>'+esc(s.title)+'</h3><p>'+esc(s.public_description||s.premise)+'</p><strong>'+new Date(s.scheduled_release_at).toLocaleString()+'</strong></div></article>').join('')}
 host.innerHTML=list.length?list.map(s=>'<article class="nel-card"><div class="nel-card-top"><span class="cr-pill">'+esc(s.genre)+'</span><button class="nel-follow" type="button" data-follow="'+s.id+'" aria-pressed="'+followed.has(s.id)+'">'+(followed.has(s.id)?'Following ✓':'＋ Follow story')+'</button></div>'+(s.coverUrl?'<img class="nel-cover" src="'+esc(s.coverUrl)+'" alt="Cover artwork for '+esc(s.title)+'">':'')+'<h3>'+esc(s.title)+'</h3><p>'+esc(s.public_description||s.premise)+'</p><div class="nel-card-meta">'+Number(s.segment_count||0)+' published contribution(s) · '+Math.round((s.total_duration_seconds||0)/60)+' min · '+esc(s.status)+'</div>'+(s.audioUrl?'<audio class="nel-audio" controls preload="none" src="'+esc(s.audioUrl)+'"></audio><div class="nel-version">Continuous master · version '+s.version+'</div>':'<div class="nel-listen-empty">The first approved master is being prepared. Check back soon.</div>')+'<div class="nel-credits"><strong>VOICES IN THIS STORY</strong><div class="nel-credit-pills">'+(s.creators.length?s.creators.map(c=>'<span>'+esc(c)+'</span>').join(''):'<span>Creator credits will appear after the first published contribution.</span>')+'</div></div></article>').join(''):'<div class="nel-listen-empty">No public stories match that search.</div>';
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
  if(ids.length){const prof=await DB().from('podcasting_profiles').select('id,display_name,username').in('id',ids);if(!prof.error)names=(prof.data||[]).map(x=>x.display_name||x.username||'Podcasting creator')}
  const coverUrl=p.cover_image_path?DB().storage.from('neverending-artwork').getPublicUrl(p.cover_image_path).data?.publicUrl||'':'';
  return {...p,audioUrl,coverUrl,version,creators:names};
 }));
 const released=stories.filter(s=>!s.scheduled_release_at||new Date(s.scheduled_release_at).getTime()<=Date.now()).length,upcomingCount=stories.length-released;status.textContent=released+' released '+(released===1?'story':'stories')+' available'+(upcomingCount?' · '+upcomingCount+' upcoming premiere(s)':'')+'. Follow a story to save it on this device.';
 render();
}
document.addEventListener('DOMContentLoaded',()=>{
 const nav=$('[data-header] nav');if(nav&&!nav.querySelector('a[href*="/neverending/listen/"]')){const a=document.createElement('a');a.href='./';a.textContent='Listen';nav.appendChild(a)}
 $('#nel-search')?.addEventListener('input',render);
 document.querySelector('.nel-library')?.addEventListener('click',e=>{const b=e.target.closest('[data-follow]');if(!b)return;const id=b.dataset.follow;if(followed.has(id))followed.delete(id);else followed.add(id);save();render()});
 load();
});
})();