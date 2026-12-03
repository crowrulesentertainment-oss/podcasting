(() => {
"use strict";
const db=window.crSupabase,params=new URLSearchParams(location.search),festivalId=params.get("id");
const $=id=>document.getElementById(id),esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user,festival,staff=[],assignments=[],studios=[],canManage=false,channels=[],activeScope="network",feedTimer=null,channel=null;
const messages="podcast_documentary_festival_network_messages",notifications="podcast_documentary_festival_network_notifications";
function addPanel(){
 const root=$("#networkApp");if(!root||$("#phase562Comms"))return;
 const panel=document.createElement("section");panel.id="phase562Comms";panel.className="panel";
 panel.innerHTML=`<div class="panel-head"><div><span class="eyebrow">PHASE 5.62 · PRODUCTION COMMUNICATIONS</span><h2>Network communications & crew alerts</h2><p class="muted">Private festival staff messaging, studio channels, announcements and incident response inbox</p></div><button class="btn" id="p562Refresh">Refresh</button></div>
 <div class="two-col"><section><div class="form-grid"><label>Channel<select id="p562Scope"><option value="network">Network-wide</option></select></label><label>Priority<select id="p562Priority"><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option></select></label></div><div id="p562Feed" class="record-list" style="max-height:360px;overflow:auto"></div><form id="p562Message" class="form-grid"><label class="wide">Message<textarea name="body" rows="3" maxlength="4000" required placeholder="Coordinate with the production team…"></textarea></label><label id="p562TypeWrap">Message type<select name="message_type"><option value="message">Crew message</option><option value="announcement">Network announcement</option></select></label><button class="btn primary" type="submit">Send message</button></form></section>
 <section><div class="panel-head"><div><span class="eyebrow">PERSONAL INBOX</span><h3>Crew alerts & response</h3></div><span id="p562Unread" class="status">0 unread</span></div><div id="p562Inbox" class="record-list" style="max-height:520px;overflow:auto"></div></section></div>
 <p class="muted" id="p562Status">Loading communication workspace…</p>`;
 root.append(panel);
 $("#p562Refresh").onclick=refreshAll;$("#p562Scope").onchange=async()=>{activeScope=$("#p562Scope").value;await loadMessages();subscribe();};
 $("#p562Message").onsubmit=sendMessage;
}
function isLead(){return festival?.created_by===user?.id||staff.some(s=>s.user_id===user?.id&&["director","technical_director","producer","stage_manager"].includes(s.role));}
async function init(){
 if(!db||!festivalId)return;
 try{
  const u=await db.auth.getUser();user=u.data?.user;if(!user)return;
  const f=await db.from("podcast_documentary_festivals").select("id,title,created_by").eq("id",festivalId).single();if(f.error)throw f.error;festival=f.data;
  const [s,a,st]=await Promise.all([
   db.from("podcast_documentary_festival_staff").select("user_id,role,display_name").eq("festival_id",festivalId),
   db.from("podcast_documentary_festival_network_assignments").select("studio_id,user_id,assignment_role").eq("festival_id",festivalId),
   db.from("podcast_documentary_festival_studios").select("id,name").eq("festival_id",festivalId).order("name")
  ]);
  if(s.error)throw s.error;staff=s.data||[];assignments=a.data||[];studios=st.data||[];canManage=isLead();
  addPanel();if(!$("#phase562Comms"))return;
  const scope=$("#p562Scope");scope.innerHTML='<option value="network">Network-wide</option>'+studios.filter(x=>canManage||assignments.some(a=>a.studio_id===x.id&&a.user_id===user.id)).map(x=>'<option value="'+esc(x.id)+'">Studio · '+esc(x.name)+'</option>').join("");
  if(!canManage)$("#p562TypeWrap").style.display="none";
  $("#p562Status").textContent=festival.title+" · "+(canManage?"Director communications enabled":"Crew communications enabled");
  await refreshAll();subscribe();
 }catch(e){const n=$("#p562Status");if(n)n.textContent="Communications unavailable: "+e.message;}
}
async function loadMessages(){
 const scope=$("#p562Scope")?.value||"network";
 let q=db.from(messages).select("id,studio_id,sender_id,message_type,body,created_at").eq("festival_id",festivalId).order("created_at",{ascending:false}).limit(60);
 q=scope==="network"?q.is("studio_id",null):q.eq("studio_id",scope);
 const r=await q;if(r.error)throw r.error;
 const rows=(r.data||[]).reverse();
 $("#p562Feed").innerHTML=rows.length?rows.map(m=>{const name=staff.find(s=>s.user_id===m.sender_id)?.display_name||(m.sender_id===festival.created_by?"Festival owner":"Crew member");return '<div class="record"><div><strong>'+esc(name)+' · '+esc(m.message_type.replaceAll("_"," "))+'</strong><p style="white-space:pre-wrap">'+esc(m.body)+'</p><p class="muted">'+esc(new Date(m.created_at).toLocaleString())+'</p></div></div>';}).join(""):'<p class="muted">No messages in this channel yet.</p>';
 const box=$("#p562Feed");box.scrollTop=box.scrollHeight;
}
async function loadInbox(){
 const r=await db.from(notifications).select("id,incident_id,notification_type,title,body,priority,read_at,acknowledged_at,created_at").eq("recipient_id",user.id).eq("festival_id",festivalId).order("created_at",{ascending:false}).limit(60);
 if(r.error)throw r.error;const rows=r.data||[],unread=rows.filter(x=>!x.read_at).length;
 $("#p562Unread").textContent=unread+" unread";
 $("#p562Inbox").innerHTML=rows.length?rows.map(n=>'<div class="record"><div><strong>'+esc(n.title)+'</strong><p>'+esc(n.body||"Production alert")+'</p><p class="muted">'+esc(n.priority.toUpperCase())+' · '+esc(new Date(n.created_at).toLocaleString())+' · '+(n.acknowledged_at?"Acknowledged":n.read_at?"Read":"Unread")+'</p><div style="display:flex;gap:6px;margin-top:7px">'+(n.read_at?"":'<button class="btn small" data-read="'+n.id+'">Mark read</button>')+(n.acknowledged_at?"":'<button class="btn small primary" data-ack="'+n.id+'">Acknowledge</button>')+(n.incident_id?'<a class="btn small" href="documentary-festival-network.html?id='+encodeURIComponent(festivalId)+'#incident-'+n.incident_id+'">Incident</a>':"")+'</div></div></div>').join(""):'<p class="muted">No crew alerts. New incidents will appear here automatically.</p>';
 $("#p562Inbox").querySelectorAll("[data-read]").forEach(b=>b.onclick=()=>markNotification(b.dataset.read,"read_at"));
 $("#p562Inbox").querySelectorAll("[data-ack]").forEach(b=>b.onclick=()=>markNotification(b.dataset.ack,"acknowledged_at"));
}
async function markNotification(id,field){
 const r=await db.from(notifications).update({[field]:new Date().toISOString(),read_at:new Date().toISOString()}).eq("id",id).eq("recipient_id",user.id);
 if(r.error)throw r.error;await loadInbox();
}
async function sendMessage(ev){
 ev.preventDefault();const form=ev.currentTarget,body=new FormData(form).get("body")?.toString().trim(),type=new FormData(form).get("message_type")||"message",scope=$("#p562Scope").value;
 if(!body)return;
 const r=await db.from(messages).insert({festival_id:festivalId,studio_id:scope==="network"?null:scope,sender_id:user.id,message_type:type,body}).select("id").single();
 if(r.error){$("#p562Status").textContent="Message not sent: "+r.error.message;return;}
 form.reset();await loadMessages();$("#p562Status").textContent="Message sent to "+(scope==="network"?"network crew":"studio channel")+".";
}
function subscribe(){
 if(channel)db.removeChannel(channel);const scope=$("#p562Scope")?.value||"network",filter=scope==="network"?"studio_id=is.null":"studio_id=eq."+scope;
 channel=db.channel("cr-festival-comms-"+festivalId+"-"+scope)
 .on("postgres_changes",{event:"*",schema:"public",table:messages,filter:"festival_id=eq."+festivalId},()=>loadMessages().catch(()=>{}))
 .on("postgres_changes",{event:"*",schema:"public",table:notifications,filter:"recipient_id=eq."+user.id},()=>loadInbox().catch(()=>{}))
 .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")$("#p562Status").textContent="Live updates unavailable; use Refresh to check for new messages.";});
}
async function refreshAll(){try{await Promise.all([loadMessages(),loadInbox()]);$("#p562Status").textContent="Communications refreshed · "+new Date().toLocaleTimeString();}catch(e){$("#p562Status").textContent=e.message;}}
document.addEventListener("DOMContentLoaded",init);
if(document.readyState!=="loading")init();
window.addEventListener("beforeunload",()=>{if(channel)db.removeChannel(channel);clearInterval(feedTimer);});
})();