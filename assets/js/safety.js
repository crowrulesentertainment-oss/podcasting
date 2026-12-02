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
   const [memberResult,directResult]=await Promise.all([
    db.from("podcast_member_blocks").select("id,blocked_user_id,created_at").eq("blocker_user_id",user.id).order("created_at",{ascending:false}),
    db.from("podcast_direct_blocks").select("blocked_user_id,created_at").eq("blocker_id",user.id).order("created_at",{ascending:false})
   ]);
   if(memberResult.error||directResult.error){target.innerHTML='<div class="social-empty">Your block list could not be loaded: '+esc(memberResult.error?.message||directResult.error?.message)+'</div>';return}
   const blocks=[
    ...(memberResult.data||[]).map(x=>({...x,block_type:"Community"})),
    ...(directResult.data||[]).map(x=>({...x,id:"direct:"+x.blocked_user_id,block_type:"Direct messages"}))
   ].sort((x,y)=>new Date(y.created_at)-new Date(x.created_at));
   root.querySelector("#blockCount").textContent=blocks.length+" members";
   if(!blocks.length){target.innerHTML='<div class="social-empty">You have not blocked any members.</div>';return}
   const ids=[...new Set(blocks.map(x=>x.blocked_user_id))];
   const {data:profiles}=await db.from("community_profiles").select("id,display_name,username,avatar_url").in("id",ids);
   const map=new Map((profiles||[]).map(x=>[x.id,x]));
   target.innerHTML=blocks.map(b=>{const p=map.get(b.blocked_user_id)||{};return '<article class="safety-list-row"><div class="safety-person"><div class="safety-avatar">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':'<span>CR</span>')+'</div><div><strong>'+esc(p.display_name||"CrowRules member")+'</strong><p class="social-muted">'+esc(b.block_type)+' · '+(p.username?'@'+esc(p.username)+' · ':'')+'Blocked '+esc(when(b.created_at))+'</p></div></div><button class="button button-outline" data-unblock="'+esc(b.id)+'">Unblock</button></article>'}).join("");
  }
  async function loadReports(){
   const target=root.querySelector("#myReports");
   const [community,member,direct]=await Promise.all([
    db.from("community_reports").select("id,target_type,reason,details,status,created_at,resolution_summary,appeal_message,appeal_requested_at").eq("reporter_id",user.id).order("created_at",{ascending:false}).limit(100),
    db.from("podcast_member_reports").select("id,reason,status,created_at,resolved_at").eq("reporter_user_id",user.id).order("created_at",{ascending:false}).limit(100),
    db.from("podcast_direct_reports").select("id,reason,details,status,created_at").eq("reporter_id",user.id).order("created_at",{ascending:false}).limit(100)
   ]);
   if(community.error||member.error||direct.error){target.innerHTML='<div class="social-empty">Your reports could not be loaded: '+esc(community.error?.message||member.error?.message||direct.error?.message)+'</div>';return}
   const rows=[...(community.data||[]).map(x=>({...x,type:"Community · "+x.target_type})),...(member.data||[]).map(x=>({...x,type:"Member"})),...(direct.data||[]).map(x=>({...x,type:"Private message"}))].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
   if(!rows.length){target.innerHTML='<div class="social-empty">You have not submitted any reports yet.</div>';return}
   target.innerHTML=rows.map(r=>{const community=r.type.startsWith("Community"),canAppeal=community&&["resolved","dismissed"].includes(r.status)&&!r.appeal_requested_at;return '<article class="safety-report-row"><div class="safety-report-top"><span class="social-pill">'+esc(r.type)+'</span><span class="safety-status">'+esc(status(r.status))+'</span></div><p><strong>Reason:</strong> '+esc(r.reason)+'</p>'+(r.details?'<p class="social-muted">'+esc(r.details)+'</p>':'')+(community&&r.resolution_summary?'<div class="safety-outcome"><strong>Review outcome</strong><p>'+esc(r.resolution_summary)+'</p></div>':'')+(community&&r.appeal_requested_at?'<div class="safety-appeal"><strong>Appeal submitted</strong><p>'+esc(r.appeal_message||"Your request for another review was received.")+'</p><small class="social-muted">'+esc(when(r.appeal_requested_at))+' · Awaiting moderator review</small></div>':'')+(canAppeal?'<form class="safety-appeal-form" data-appeal-form="'+esc(r.id)+'"><label class="social-field"><span>Request another review</span><textarea name="appeal_message" minlength="10" maxlength="1000" required placeholder="Explain why you are requesting another review (10–1,000 characters)."></textarea></label><button type="submit" class="button button-outline" data-appeal-report="'+esc(r.id)+'">Submit appeal</button></form>':'')+'<small class="social-muted">Submitted '+esc(when(r.created_at))+(r.resolved_at?' · Updated '+esc(when(r.resolved_at)):'')+'</small></article>'}).join("");
  }
  root.addEventListener("submit",async ev=>{
   const form=ev.target.closest("[data-appeal-form]");if(!form)return;
   ev.preventDefault();
   const btn=form.querySelector("[data-appeal-report]"),messageText=String(new FormData(form).get("appeal_message")||"").trim();
   if(messageText.length<10||messageText.length>1000){message("Appeal messages must be between 10 and 1,000 characters.","error");return}
   btn.disabled=true;
   const {error}=await db.rpc("request_community_report_appeal",{p_report_id:form.dataset.appealForm,p_message:messageText});
   if(error){btn.disabled=false;message("Your appeal could not be submitted: "+error.message,"error");return}
   message("Your appeal was submitted. The report is back in the moderation review queue.","success");
   await loadReports();
  });
  root.addEventListener("click",async ev=>{
   const btn=ev.target.closest("[data-unblock]");if(!btn)return;
   if(!confirm("Unblock this member? Their content may appear in your community feed again."))return;
   btn.disabled=true;
   const direct=btn.dataset.unblock.startsWith("direct:");
    const blockedId=direct?btn.dataset.unblock.slice(7):null;
    const {error}=direct
     ?await db.from("podcast_direct_blocks").delete().eq("blocker_id",user.id).eq("blocked_user_id",blockedId)
     :await db.from("podcast_member_blocks").delete().eq("id",btn.dataset.unblock).eq("blocker_user_id",user.id);
   if(error){btn.disabled=false;message("Could not unblock this member: "+error.message,"error");return}
   message("Member unblocked. Your feed will include their public content again.","success");
   await loadBlocks();
  });
  await Promise.all([loadBlocks(),loadReports()]);
 }
 init().catch(e=>{if(root)root.innerHTML='<section class="social-panel"><h1>Safety &amp; privacy</h1><p class="social-error">'+esc(e.message)+'</p></section>'});
})();