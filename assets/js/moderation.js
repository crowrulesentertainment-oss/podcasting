(() => {
 const db=window.crSupabase,root=document.querySelector("#moderationContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const shortId=s=>s?String(s).slice(0,8)+"…":"Unavailable";
 let communityReports=[],memberReports=[],directReports=[],activityById=new Map(),filter="open";
 const statusLabel=s=>({open:"Open",reviewing:"In review",resolved:"Resolved",dismissed:"Dismissed"}[s]||s);
 async function init(){
  if(!root||!db)return;
  const {data:{user}}=await db.auth.getUser();
  if(!user){root.innerHTML='<section class="social-panel"><h1>Moderation</h1><p>Sign in with an authorized administrator account.</p><a class="button button-red" href="login.html">Log in</a></section>';return}
  const {data:isAdmin,error:adminError}=await db.rpc("crowrules_is_admin");
  if(adminError||!isAdmin){root.innerHTML='<section class="social-panel"><h1>Moderation</h1><p class="social-empty">This area is restricted to authorized CrowRules platform administrators.</p></section>';return}
  root.innerHTML=`
   <section class="social-panel moderation-dashboard">
    <span class="eyebrow">COMMUNITY SAFETY</span>
    <div class="moderation-heading"><div><h1>Moderation dashboard</h1><p class="social-muted">Review member and community reports. Content actions are limited to existing moderation controls.</p></div><button class="button button-outline" id="refreshModeration">Refresh queue</button></div>
    <div class="moderation-stats" id="moderationStats"></div>
    <div class="moderation-toolbar"><label for="moderationFilter">Show reports</label><select id="moderationFilter"><option value="open">Open</option><option value="reviewing">In review</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option><option value="all">All reports</option></select></div>
    <div id="moderationQueue"><div class="social-empty">Loading reports…</div></div><section class="moderation-audit"><div class="moderation-card-head"><div><span class="eyebrow">ACCOUNTABILITY</span><h2>Recent moderation audit</h2></div><small>Administrator-only history</small></div><div id="moderationAudit"><div class="social-empty">Loading audit history…</div></div></section>
    <p id="moderationMessage" class="social-message" aria-live="polite"></p>
   </section>`;
  const queue=root.querySelector("#moderationQueue"),message=root.querySelector("#moderationMessage"),filterSelect=root.querySelector("#moderationFilter");
  async function load(){
   queue.innerHTML='<div class="social-empty">Loading reports…</div>';
   const [communityResult,memberResult,directResult]=await Promise.all([
    db.from("community_reports").select("id,reporter_id,target_type,target_id,reason,details,status,created_at,resolution_summary,appeal_message,appeal_requested_at").order("created_at",{ascending:false}).limit(200),
    db.from("podcast_member_reports").select("id,reporter_user_id,reported_user_id,reason,status,created_at,admin_notes,resolved_at,resolved_by").order("created_at",{ascending:false}).limit(200),
    db.from("podcast_direct_reports").select("id,conversation_id,message_id,reporter_id,reported_user_id,reason,details,status,created_at").order("created_at",{ascending:false}).limit(200)
   ]);
   if(communityResult.error||memberResult.error||directResult.error){
    queue.innerHTML='<div class="social-empty">The moderation queue could not load: '+esc(communityResult.error?.message||memberResult.error?.message||directResult.error?.message)+'</div>';return;
   }
   communityReports=(communityResult.data||[]).map(r=>({...r,reportType:"community"}));
   memberReports=(memberResult.data||[]).map(r=>({...r,reportType:"member"}));
   directReports=(directResult.data||[]).map(r=>({...r,reportType:"direct"}));
   const auditRoot=root.querySelector("#moderationAudit");
   const auditResult=await db.from("cr_podcast_admin_audit").select("admin_user_id,action,entity_type,entity_id,details,created_at").in("entity_type",["community_reports","podcast_member_reports","podcast_direct_reports"]).order("created_at",{ascending:false}).limit(40);
   if(auditRoot){
    if(auditResult.error)auditRoot.innerHTML='<div class="social-empty">Audit history is unavailable: '+esc(auditResult.error.message)+'</div>';
    else if(!auditResult.data?.length)auditRoot.innerHTML='<div class="social-empty">No moderation decisions have been recorded yet.</div>';
    else auditRoot.innerHTML=auditResult.data.map(a=>'<article class="moderation-audit-row"><div><strong>'+esc(a.action.replace(/^database\\./,"").replaceAll("."," · "))+'</strong><p>'+esc(a.entity_type)+' · '+esc(shortId(a.entity_id))+'</p><small>'+esc(when(a.created_at))+' · Admin '+esc(shortId(a.admin_user_id))+'</small></div><details><summary>Change details</summary><pre>'+esc(JSON.stringify(a.details?.changed_fields||a.details||{},null,2))+'</pre></details></article>').join("");
   }
   const ids=[...new Set(communityReports.map(r=>r.target_id))];
   activityById=new Map();
   if(ids.length){
    const {data:items}=await db.from("cr_podcast_activity_v5").select("id,user_id,activity_type,payload,is_public").in("id",ids);
    activityById=new Map((items||[]).map(x=>[x.id,x]));
   }
   render();
  }
  function render(){
   const all=[...communityReports,...memberReports,...directReports],counts={open:0,reviewing:0,resolved:0,dismissed:0};
   all.forEach(r=>{if(counts[r.status]!==undefined)counts[r.status]++});
   root.querySelector("#moderationStats").innerHTML=[
    ["Open",counts.open,"is-warning"],["In review",counts.reviewing,""],["Resolved",counts.resolved,"is-complete"],["Dismissed",counts.dismissed,""]
   ].map(([label,count,cls])=>'<div class="moderation-stat '+cls+'"><span>'+label+'</span><strong>'+count+'</strong></div>').join("");
   const visible=all.filter(r=>filter==="all"||r.status===filter).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
   if(!visible.length){queue.innerHTML='<div class="social-empty">No '+(filter==="all"?"":esc(statusLabel(filter).toLowerCase())+" ")+'reports to display.</div>';return}
   queue.innerHTML=visible.map(r=>r.reportType==="community"
    ? communityCard(r)
    : r.reportType==="direct"?directCard(r):memberCard(r)
   ).join("");
  }
  function communityCard(r){
   const item=activityById.get(r.target_id),payload=item?.payload||{},hidden=item?.is_public===false;
   const content=payload.body||payload.text||"Content unavailable or not text-based.";
   const canHide=["post","comment"].includes(r.target_type)&&!!item;
   let actions="";
   if(r.status==="open")actions+='<button class="button button-outline" data-kind="community" data-action="review" data-id="'+esc(r.id)+'">Mark in review</button>';
   if(["open","reviewing"].includes(r.status)){
    if(canHide&&!hidden)actions+='<button class="button button-red" data-kind="community" data-action="hide" data-id="'+esc(r.id)+'">Hide content & resolve</button>';
    actions+='<button class="button button-outline" data-kind="community" data-action="dismiss" data-id="'+esc(r.id)+'">Dismiss report</button>';
   }
   if(r.status==="resolved"&&canHide&&hidden)actions+='<button class="button button-outline" data-kind="community" data-action="restore" data-id="'+esc(r.id)+'">Restore content</button>';
   return '<article class="moderation-report"><div class="moderation-card-head"><div><span class="social-pill">Community · '+esc(r.target_type)+'</span> <span class="social-pill">'+esc(statusLabel(r.status))+'</span></div><small>'+esc(when(r.created_at))+'</small></div><p><b>Reason:</b> '+esc(r.reason)+'</p><p><b>Details:</b> '+esc(r.details||"No additional details provided.")+'</p>'+(r.appeal_requested_at?'<div class="moderation-context moderation-appeal"><b>Member appeal · '+esc(when(r.appeal_requested_at))+'</b><p>'+esc(r.appeal_message||"No appeal text supplied.")+'</p></div>':'')+'<div class="moderation-context"><b>Reported content</b><p>'+esc(content)+'</p><small>Author ID: '+esc(shortId(item?.user_id))+' · '+(hidden?"Hidden from public view":"Public visibility")+'</small></div>'+(r.resolution_summary?'<div class="moderation-context moderation-outcome"><b>Public outcome summary</b><p>'+esc(r.resolution_summary)+'</p></div>':'')+(["open","reviewing"].includes(r.status)?'<label class="social-field moderation-public-summary"><span>Public outcome summary (shown to the reporter)</span><textarea rows="2" maxlength="1000" data-resolution-for="'+esc(r.id)+'" placeholder="Briefly explain the decision. This is visible to the person who reported it.">'+esc(r.resolution_summary||"")+'</textarea></label>':'')+'<p class="social-muted">Report '+esc(shortId(r.id))+' · Reporter '+esc(shortId(r.reporter_id))+'</p><div class="social-actions">'+(actions||'<span class="social-muted">No further action available.</span>')+'</div></article>';
  }
  function directCard(r){
   const active=["open","reviewing"].includes(r.status);
   const actions=active
    ? (r.status==="open"?'<button class="button button-outline" data-kind="direct" data-action="review" data-id="'+esc(r.id)+'">Mark in review</button>':"")+
      '<button class="button button-red" data-kind="direct" data-action="resolve" data-id="'+esc(r.id)+'">Resolve report</button><button class="button button-outline" data-kind="direct" data-action="dismiss" data-id="'+esc(r.id)+'">Dismiss report</button>'
    : '<span class="social-muted">Decision recorded.</span>';
   return '<article class="moderation-report"><div class="moderation-card-head"><div><span class="social-pill">Private message report</span> <span class="social-pill">'+esc(statusLabel(r.status))+'</span></div><small>'+esc(when(r.created_at))+'</small></div><p><b>Reason:</b> '+esc(r.reason)+'</p><p><b>Details:</b> '+esc(r.details||"No additional details provided.")+'</p><p class="social-muted">Reported member '+esc(shortId(r.reported_user_id))+' · Reporter '+esc(shortId(r.reporter_id))+'</p><p class="social-muted">Conversation '+esc(shortId(r.conversation_id))+(r.message_id?' · Message '+esc(shortId(r.message_id)):"")+' · Report '+esc(shortId(r.id))+'</p><div class="social-actions">'+actions+'</div></article>';
  }
  function memberCard(r){
   const actions=r.status==="open"
    ? '<button class="button button-outline" data-kind="member" data-action="review" data-id="'+esc(r.id)+'">Mark in review</button>'
    : "";
   const active=["open","reviewing"].includes(r.status);
   return '<article class="moderation-report"><div class="moderation-card-head"><div><span class="social-pill">Member report</span> <span class="social-pill">'+esc(statusLabel(r.status))+'</span></div><small>'+esc(when(r.created_at))+'</small></div><p><b>Reason:</b> '+esc(r.reason)+'</p><p><b>Reported member:</b> '+esc(shortId(r.reported_user_id))+'</p><p class="social-muted">Reporter '+esc(shortId(r.reporter_user_id))+' · Report '+esc(shortId(r.id))+'</p>'+(r.admin_notes?'<div class="moderation-context"><b>Moderator notes</b><p>'+esc(r.admin_notes)+'</p></div>':"")+(active?'<label class="social-field moderation-notes"><span>Moderator notes (optional)</span><textarea rows="2" maxlength="2000" data-notes-for="'+esc(r.id)+'" placeholder="Record the review outcome or context"></textarea></label><div class="social-actions">'+actions+'<button class="button button-red" data-kind="member" data-action="resolve" data-id="'+esc(r.id)+'">Resolve report</button><button class="button button-outline" data-kind="member" data-action="dismiss" data-id="'+esc(r.id)+'">Dismiss report</button></div>':'<p class="social-muted">Decision recorded '+esc(when(r.resolved_at))+'</p>')+'</article>';
  }
  filterSelect.addEventListener("change",()=>{filter=filterSelect.value;render()});
  root.querySelector("#refreshModeration").addEventListener("click",load);
  queue.addEventListener("click",async event=>{
   const btn=event.target.closest("button[data-action]");if(!btn)return;
   const action=btn.dataset.action,kind=btn.dataset.kind,id=btn.dataset.id;
   if(action==="hide"&&!confirm("Hide this community content from public view?"))return;
   if(action==="restore"&&!confirm("Restore this community content to public view?"))return;
   if(action==="resolve"&&!confirm("Mark this member report as resolved?"))return;
   btn.disabled=true;message.textContent="Saving moderation decision…";
   let result;
   if(kind==="community"){const summary=root.querySelector('[data-resolution-for="'+CSS.escape(id)+'"]')?.value?.trim()||null;result=await db.rpc("moderate_community_report",{p_report_id:id,p_action:action,p_resolution_summary:summary});}
   else if(kind==="direct")result=await db.from("podcast_direct_reports").update({status:action==="review"?"reviewing":action==="resolve"?"resolved":"dismissed"}).eq("id",id);
   else{
    const notes=root.querySelector('[data-notes-for="'+CSS.escape(id)+'"]')?.value??null;
    result=await db.rpc("moderate_member_report",{p_report_id:id,p_action:action,p_admin_notes:notes});
   }
   if(result.error){message.textContent="Could not save: "+result.error.message;btn.disabled=false;return}
   message.textContent="Moderation decision saved.";
   await load();
  });
  await load();
 }
 init().catch(error=>{if(root)root.innerHTML='<section class="social-panel"><h1>Moderation</h1><p class="social-error">'+esc(error.message)+'</p></section>'});
})();