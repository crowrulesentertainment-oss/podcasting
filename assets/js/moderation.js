(() => {
 const db=window.crSupabase,root=document.querySelector("#moderationContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 async function init(){
  if(!root||!db)return;
  const {data:{user}}=await db.auth.getUser();
  if(!user){root.innerHTML='<section class="social-panel"><h1>Moderation</h1><p>Sign in with an authorized administrator account.</p><a class="button button-red" href="login.html">Log in</a></section>';return}
  const {data:isAdmin,error:adminError}=await db.rpc("crowrules_is_admin");
  if(adminError||!isAdmin){root.innerHTML='<section class="social-panel"><h1>Moderation</h1><p class="social-empty">This area is restricted to authorized CrowRules administrators and moderators.</p></section>';return}
  root.innerHTML='<section class="social-panel"><span class="eyebrow">COMMUNITY SAFETY</span><h1>Moderation queue</h1><p class="social-muted">Review member reports. Hiding content removes it from public community views without deleting its record.</p><div id="moderationQueue"><div class="social-empty">Loading reports…</div></div><p id="moderationMessage" class="social-message" aria-live="polite"></p></section>';
  const queue=document.querySelector("#moderationQueue"),message=document.querySelector("#moderationMessage");
  async function load(){
   const {data:reports,error}=await db.from("community_reports").select("id,reporter_id,target_type,target_id,reason,details,status,created_at").order("created_at",{ascending:false}).limit(100);
   if(error){queue.innerHTML='<div class="social-empty">The moderation queue could not load: '+esc(error.message)+'</div>';return}
   if(!reports?.length){queue.innerHTML='<div class="social-empty">No reports have been submitted.</div>';return}
   const ids=[...new Set(reports.map(r=>r.target_id))];
   const {data:items}=await db.from("cr_podcast_activity_v5").select("id,user_id,activity_type,payload,is_public").in("id",ids);
   const content=new Map((items||[]).map(x=>[x.id,x]));
   queue.innerHTML=reports.map(r=>{const item=content.get(r.target_id),payload=item?.payload||{};const open=r.status==="open",canRestore=r.status==="resolved"&&item?.is_public===false;return '<article class="moderation-report"><div class="community-feed-head"><strong>'+esc(r.target_type)+' report</strong><span class="social-pill">'+esc(r.status)+'</span></div><p><b>Reason:</b> '+esc(r.reason)+'</p><p><b>Details:</b> '+esc(r.details||"No additional details provided.")+'</p><p><b>Reported content:</b> '+esc(payload.body||"Content unavailable or not text-based.")+'</p><p class="social-muted">Report '+esc(r.id)+' · '+esc(when(r.created_at))+' · '+(item?.is_public===false?"Hidden":"Public")+'</p><div class="social-actions">'+(open?'<button class="button button-red" data-action="hide" data-id="'+esc(r.id)+'">Hide content & resolve</button><button class="button button-outline" data-action="dismiss" data-id="'+esc(r.id)+'">Dismiss report</button>':(canRestore?'<button class="button button-outline" data-action="restore" data-id="'+esc(r.id)+'">Restore content</button>':'<span class="social-muted">No further action</span>'))+'</div></article>'}).join("");
   queue.querySelectorAll("[data-action]").forEach(btn=>btn.addEventListener("click",async()=>{const action=btn.dataset.action;if(action==="hide"&&!confirm("Hide this community content from public view?"))return;if(action==="restore"&&!confirm("Restore this content to public view?"))return;btn.disabled=true;const {data,error}=await db.rpc("moderate_community_report",{p_report_id:btn.dataset.id,p_action:action});if(error){message.textContent=error.message;btn.disabled=false;return}message.textContent="Moderation action completed.";await load()}));
  }
  await load();
 }
 init();
})();