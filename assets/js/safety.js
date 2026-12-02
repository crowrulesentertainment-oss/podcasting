(() => {
 const db=window.crSupabase,root=document.querySelector("#safetyContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const status=s=>({open:"Received",new:"Received",pending:"Received",reviewing:"In review",resolved:"Resolved",dismissed:"Closed"}[String(s||"").toLowerCase()]||String(s||"Submitted"));
 const message=(t,kind="")=>{const el=root.querySelector("#safetyMessage");if(el){el.className="social-message "+(kind?"social-"+kind:"");el.textContent=t}};
 async function init(){
  if(!root||!db)return;
  const {data:{user}}=await db.auth.getUser();
  if(!user){root.innerHTML='<section class="social-panel"><h1>Safety &amp; privacy</h1><p>Sign in to manage blocked members and view your reports.</p><a class="button button-red" href="login.html">Log in</a></section>';return}
  root.innerHTML=`
   <section class="social-panel safety-intro"><span class="eyebrow">YOUR COMMUNITY CONTROLS</span><h1>Safety &amp; privacy</h1><p class="social-muted">Manage members you have blocked and check the status of reports you have submitted. Your controls are private to your account.</p><div id="safetyMessage" class="social-message" aria-live="polite"></div></section>
   <section class="social-panel"><div class="safety-section-head"><div><span class="eyebrow">YOUR BLOCK LIST</span><h2>Blocked members</h2></div><span class="social-pill" id="blockCount">0 members</span></div><div id="blockedList"><div class="social-empty">Loading your block list…</div></div></section>
   <section class="social-panel"><span class="eyebrow">REPORT FOLLOW-UP</span><h2>Reports you submitted</h2><p class="social-muted">Only reports submitted by your account are shown here. Moderator-only notes and other members' reports are never displayed.</p><div id="myReports"><div class="social-empty">Loading your reports…</div></div></section>`;
  async function loadBlocks(){
   const target=root.querySelector("#blockedList");
   const {data:blocks,error}=await db.from("podcast_member_blocks").select("id,blocked_user_id,created_at").eq("blocker_user_id",user.id).order("created_at",{ascending:false});
   if(error){target.innerHTML='<div class="social-empty">Your block list could not be loaded: '+esc(error.message)+'</div>';return}
   root.querySelector("#blockCount").textContent=(blocks||[]).length+" members";
   if(!blocks?.length){target.innerHTML='<div class="social-empty">You have not blocked any members.</div>';return}
   const ids=blocks.map(x=>x.blocked_user_id);
   const {data:profiles}=await db.from("community_profiles").select("id,display_name,username,avatar_url").in("id",ids);
   const map=new Map((profiles||[]).map(x=>[x.id,x]));
   target.innerHTML=blocks.map(b=>{const p=map.get(b.blocked_user_id)||{};return '<article class="safety-list-row"><div class="safety-person"><div class="safety-avatar">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':'<span>CR</span>')+'</div><div><strong>'+esc(p.display_name||"CrowRules member")+'</strong><p class="social-muted">'+(p.username?'@'+esc(p.username)+' · ':'')+'Blocked '+esc(when(b.created_at))+'</p></div></div><button class="button button-outline" data-unblock="'+esc(b.id)+'">Unblock</button></article>'}).join("");
  }
  async function loadReports(){
   const target=root.querySelector("#myReports");
   const [community,member]=await Promise.all([
    db.from("community_reports").select("id,target_type,reason,details,status,created_at").eq("reporter_id",user.id).order("created_at",{ascending:false}).limit(100),
    db.from("podcast_member_reports").select("id,reason,status,created_at,resolved_at").eq("reporter_user_id",user.id).order("created_at",{ascending:false}).limit(100)
   ]);
   if(community.error||member.error){target.innerHTML='<div class="social-empty">Your reports could not be loaded: '+esc(community.error?.message||member.error?.message)+'</div>';return}
   const rows=[...(community.data||[]).map(x=>({...x,type:"Community · "+x.target_type})),...(member.data||[]).map(x=>({...x,type:"Member"}))].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
   if(!rows.length){target.innerHTML='<div class="social-empty">You have not submitted any reports yet.</div>';return}
   target.innerHTML=rows.map(r=>'<article class="safety-report-row"><div class="safety-report-top"><span class="social-pill">'+esc(r.type)+'</span><span class="safety-status">'+esc(status(r.status))+'</span></div><p><strong>Reason:</strong> '+esc(r.reason)+'</p>'+(r.details?'<p class="social-muted">'+esc(r.details)+'</p>':'')+'<small class="social-muted">Submitted '+esc(when(r.created_at))+(r.resolved_at?' · Updated '+esc(when(r.resolved_at)):'')+'</small></article>').join("");
  }
  root.addEventListener("click",async ev=>{
   const btn=ev.target.closest("[data-unblock]");if(!btn)return;
   if(!confirm("Unblock this member? Their content may appear in your community feed again."))return;
   btn.disabled=true;
   const {error}=await db.from("podcast_member_blocks").delete().eq("id",btn.dataset.unblock).eq("blocker_user_id",user.id);
   if(error){btn.disabled=false;message("Could not unblock this member: "+error.message,"error");return}
   message("Member unblocked. Your feed will include their public content again.","success");
   await loadBlocks();
  });
  await Promise.all([loadBlocks(),loadReports()]);
 }
 init().catch(e=>{if(root)root.innerHTML='<section class="social-panel"><h1>Safety &amp; privacy</h1><p class="social-error">'+esc(e.message)+'</p></section>'});
})();