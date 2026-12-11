(()=>{'use strict';
const $=s=>document.querySelector(s),DB=()=>window.CRDB;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params=new URLSearchParams(location.search),requested=params.get('id');
let me=null,profile=null;\nconst safeUrl=v=>{try{const u=new URL(String(v||''));return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
function msg(t){const e=$('#ne-profile-status');if(e)e.textContent=t}
function avatar(p){return p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':'<span>'+esc((p.display_name||p.username||'C').slice(0,1).toUpperCase())+'</span>'}
async function load(){
 if(!DB()){msg('Podcasting database is unavailable.');return}
 const auth=await DB().auth.getUser();me=auth.data?.user||null;
 const id=requested||me?.id;if(!id){msg('Sign in to view your listener profile.');return}
 const result=await DB().from('podcasting_profiles').select('id,display_name,username,avatar_url,banner_url,website_url,bio,is_creator,account_type').eq('id',id).maybeSingle();
 if(result.error||!result.data){msg('Profile could not be found or is not publicly available.');return}
 profile=result.data;
 if(!profile.is_creator&&me?.id!==id){msg('This listener profile is private.');return}
 const name=profile.display_name||profile.username||'Podcasting member';
 $('#ne-profile-card').innerHTML='<div class="ne-profile-identity"><div class="ne-profile-avatar">'+avatar(profile)+'</div><div><span class="cr-pill">'+(profile.is_creator?'CREATOR PROFILE':'LISTENER PROFILE')+'</span><h1>'+esc(name)+'</h1><p>@'+esc(profile.username||'member')+'</p><p>'+esc(profile.bio||'A member of the CrowRules Podcasting community.')+'</p><a class="cr-btn alt" href="../listen/">Explore NeverEnding stories</a></div></div>';
 const [segments,owned]=await Promise.all([
  DB().from('neverending_segments').select('id,project_id,segment_number,title,duration_seconds,created_at').eq('creator_id',id).eq('status','published').order('created_at',{ascending:false}).limit(100),
  DB().from('neverending_projects').select('id,title,premise,genre,cover_image_path,segment_count,status,owner_id').eq('visibility','public').in('status',['active','completed']).eq('owner_id',id).limit(50)
 ]);
 const contributions=segments.data||[],projectIds=[...new Set(contributions.map(x=>x.project_id))];
 let contributed=[];
 if(projectIds.length){const p=await DB().from('neverending_projects').select('id,title,premise,genre,cover_image_path,segment_count,status').in('id',projectIds).eq('visibility','public');if(!p.error)contributed=p.data||[]}
 const projects=[...new Map([...(owned.data||[]),...contributed].map(p=>[p.id,p])).values()];
 if(projects.length){$('#ne-profile-portfolio').hidden=false;$('#ne-profile-projects').innerHTML=projects.map(p=>'<article class="ne-profile-project">'+(p.cover_image_path?'<img src="'+esc(DB().storage.from('neverending-artwork').getPublicUrl(p.cover_image_path).data?.publicUrl||'')+'" alt="">':'')+'<div><span class="cr-pill">'+esc(p.genre)+'</span><h3>'+esc(p.title)+'</h3><p>'+esc(p.premise)+'</p><small>'+Number(p.segment_count||0)+' published contributions</small></div></article>').join('')}
 if(contributions.length){$('#ne-profile-credits').hidden=false;$('#ne-profile-contributions').innerHTML=contributions.map(c=>'<article class="ne-profile-credit"><div><b>'+esc(c.title||'Voice contribution')+'</b><p>'+esc(projects.find(p=>p.id===c.project_id)?.title||'NeverEnding story')+' · Contribution #'+c.segment_number+'</p></div><small>'+Math.round(c.duration_seconds||0)+' sec · '+new Date(c.created_at).toLocaleDateString()+'</small></article>').join('')}
 if(me?.id===id){
  $('#ne-profile-following').hidden=false;
  const f=await DB().from('neverending_follows').select('project_id,created_at').eq('user_id',id).order('created_at',{ascending:false});
  if(f.error){$('#ne-profile-follows').textContent='Your followed stories could not be loaded: '+f.error.message}
  else if(f.data?.length){const ids=f.data.map(x=>x.project_id),p=await DB().from('neverending_projects').select('id,title,premise,genre,cover_image_path,status').in('id',ids).eq('visibility','public');const map=new Map((p.data||[]).map(x=>[x.id,x]));$('#ne-profile-follows').innerHTML=f.data.map(x=>map.get(x.project_id)).filter(Boolean).map(p=>'<article class="ne-profile-project">'+(p.cover_image_path?'<img src="'+esc(DB().storage.from('neverending-artwork').getPublicUrl(p.cover_image_path).data?.publicUrl||'')+'" alt="">':'')+'<div><span class="cr-pill">'+esc(p.genre)+'</span><h3>'+esc(p.title)+'</h3><p>'+esc(p.premise)+'</p><a href="../listen/">Listen in the public library</a></div></article>').join('')}
  else $('#ne-profile-follows').innerHTML='<p class="ne-muted">Follow stories from the listener library and they will collect here.</p>';
 }
 msg((profile.is_creator?'Creator':'Listener')+' profile · '+projects.length+' public story project(s) · '+contributions.length+' published contribution(s).');
}
document.addEventListener('submit',async e=>{if(e.target.id!=='ne-profile-edit')return;e.preventDefault();const form=e.target,status=$('#ne-profile-edit-status'),fd=new FormData(form);const username=String(fd.get('username')||'').trim().toLowerCase();if(username&&!/^[a-z0-9_]{3,30}$/.test(username)){status.textContent='Username must be 3–30 characters using letters, numbers or underscores.';return}const patch={display_name:String(fd.get('display_name')||'').trim().slice(0,80)||null,username:username||null,bio:String(fd.get('bio')||'').trim().slice(0,500)||null,avatar_url:safeUrl(fd.get('avatar_url'))||null,banner_url:safeUrl(fd.get('banner_url'))||null,website_url:safeUrl(fd.get('website_url'))||null,updated_at:new Date().toISOString()};status.textContent='Saving…';const saved=await DB().from('podcasting_profiles').update(patch).eq('id',me.id).select('id').maybeSingle();if(saved.error){status.textContent='Could not save: '+saved.error.message;return}status.textContent='Profile saved.';await load();});\ndocument.addEventListener('DOMContentLoaded',()=>{const nav=$('[data-header] nav');if(nav){const a=document.createElement('a');a.href='../listen/';a.textContent='Listen';nav.appendChild(a)}load()});
})();