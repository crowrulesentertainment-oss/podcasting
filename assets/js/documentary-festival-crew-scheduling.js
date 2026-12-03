(() => {
"use strict";
const db=window.crSupabase,festivalId=new URLSearchParams(location.search).get("id");
const $=id=>document.getElementById(id),esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let user,festival,staff=[],assignments=[],studios=[],events=[],lead=false,channel;
const shifts="podcast_documentary_festival_crew_shifts",availability="podcast_documentary_festival_crew_availability";
const leads=["director","technical_director","producer","stage_manager"];
function add(){
 const root=$("#networkApp");if(!root||$("#phase563Crew"))return;
 const p=document.createElement("section");p.id="phase563Crew";p.className="panel";
 p.innerHTML=`<div class="panel-head"><div><span class="eyebrow">PHASE 5.63 · CREW SCHEDULING</span><h2>Shift planner & availability</h2><p class="muted">Coordinate crew coverage, confirmations, availability windows and response deadlines.</p></div><button class="btn" id="p563Refresh">Refresh</button></div>
 <div class="two-col"><section><h3>My availability</h3><form id="p563Availability" class="form-grid"><label>Status<select name="availability_status"><option value="available">Available</option><option value="tentative">Tentative</option><option value="unavailable">Unavailable</option><option value="on_call">On call</option></select></label><label>From<input name="available_from" type="datetime-local" required></label><label>Until<input name="available_until" type="datetime-local" required></label><label class="wide">Note<input name="note" maxlength="1000" placeholder="Optional scheduling note"></label><button class="btn primary">Save availability</button></form><div id="p563AvailabilityList" class="record-list"></div></section>
 <section><h3>Upcoming crew shifts</h3><div id="p563MyShifts" class="record-list"></div></section></div>
 <section id="p563Manager" style="display:none;margin-top:20px"><h3>Assign a crew shift</h3><form id="p563ShiftForm" class="form-grid"><label>Studio<select name="studio_id" id="p563Studio" required></select></label><label>Crew assignment<select name="assignment_id" id="p563Assignment" required></select></label><label>Program calendar entry<select name="schedule_id" id="p563Schedule"><option value="">Not linked</option></select></label><label>Shift role<input name="role" maxlength="100" required placeholder="Camera operator"></label><label>Shift starts<input name="shift_start" type="datetime-local" required></label><label>Shift ends<input name="shift_end" type="datetime-local" required></label><label>Response deadline<input name="response_due_at" type="datetime-local" required></label><label class="wide">Producer notes<input name="notes" maxlength="2000"></label><button class="btn primary">Send shift invitation</button></form><div id="p563AllShifts" class="record-list"></div></section>
 <p class="muted" id="p563Status">Loading crew scheduling…</p>`;
 root.append(p);$("#p563Refresh").onclick=refresh;$("#p563Availability").onsubmit=saveAvailability;$("#p563ShiftForm").onsubmit=createShift;
}
function localValue(v){const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
async function init(){
 if(!db||!festivalId)return;
 try{
  const u=await db.auth.getUser();user=u.data?.user;if(!user)return;
  const f=await db.from("podcast_documentary_festivals").select("id,title,created_by").eq("id",festivalId).single();if(f.error)throw f.error;festival=f.data;
  const [s,a,st,ev]=await Promise.all([
   db.from("podcast_documentary_festival_staff").select("user_id,role,display_name").eq("festival_id",festivalId),
   db.from("podcast_documentary_festival_network_assignments").select("id,studio_id,user_id,assignment_role,availability").eq("festival_id",festivalId),
   db.from("podcast_documentary_festival_studios").select("id,name").eq("festival_id",festivalId).order("name"),
   db.from("podcast_documentary_festival_network_schedule").select("id,program_label,scheduled_start").eq("festival_id",festivalId).order("scheduled_start")
  ]);
  if(s.error)throw s.error;if(a.error)throw a.error;if(st.error)throw st.error;if(ev.error)throw ev.error;
  staff=s.data||[];assignments=a.data||[];studios=st.data||[];events=ev.data||[];
  lead=festival.created_by===user.id||staff.some(x=>x.user_id===user.id&&leads.includes(x.role));
  add();if(!$("#phase563Crew"))return;
  $("#p563Manager").style.display=lead?"block":"none";
  $("#p563Studio").innerHTML=studios.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join("");
  $("#p563Assignment").innerHTML=assignments.map(x=>{const name=staff.find(s=>s.user_id===x.user_id)?.display_name||"Crew member";return '<option value="'+esc(x.id)+'">'+esc(name+' · '+x.assignment_role+' · '+(studios.find(y=>y.id===x.studio_id)?.name||"Studio"))+'</option>';}).join("");
  $("#p563Schedule").innerHTML='<option value="">Not linked</option>'+events.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.program_label+' · '+new Date(x.scheduled_start).toLocaleString())+'</option>').join("");
  if(!assignments.length&&lead)$("#p563Status").textContent="Create network crew assignments before scheduling shifts.";
  $("#p563ShiftForm").onsubmit=createShift;
  await refresh();subscribe();
 }catch(e){const n=$("#p563Status");if(n)n.textContent="Crew scheduling unavailable: "+e.message;}
}
async function saveAvailability(ev){
 ev.preventDefault();const f=new FormData(ev.currentTarget),from=new Date(f.get("available_from")),until=new Date(f.get("available_until"));
 if(!(until>from)){alert("Availability end must be after its start.");return;}
 const row={festival_id:festivalId,user_id:user.id,availability_status:f.get("availability_status"),available_from:from.toISOString(),available_until:until.toISOString(),note:f.get("note")||""};
 const r=await db.from(availability).insert(row);if(r.error){$("#p563Status").textContent=r.error.message;return;}ev.currentTarget.reset();await refresh();
}
async function createShift(ev){
 ev.preventDefault();if(!lead)return;
 const f=new FormData(ev.currentTarget),a=assignments.find(x=>x.id===f.get("assignment_id"));if(!a){$("#p563Status").textContent="Choose a valid crew assignment.";return;}
 const start=new Date(f.get("shift_start")),end=new Date(f.get("shift_end")),due=new Date(f.get("response_due_at"));
 if(!(end>start)||!(due<=start)){alert("Shift end must be after start, and response deadline must be at or before shift start.");return;}
 const r=await db.from(shifts).insert({festival_id:festivalId,studio_id:a.studio_id,schedule_id:f.get("schedule_id")||null,assignment_id:a.id,assigned_to:a.user_id,role:f.get("role"),shift_start:start.toISOString(),shift_end:end.toISOString(),response_due_at:due.toISOString(),created_by:user.id,notes:f.get("notes")||""});
 if(r.error){$("#p563Status").textContent="Shift not created: "+r.error.message;return;}ev.currentTarget.reset();await refresh();$("#p563Status").textContent="Shift invitation sent; the assigned crew member has an in-app alert.";
}
async function refresh(){
 const [ar,sr,vr]=await Promise.all([
  db.from(availability).select("id,user_id,availability_status,available_from,available_until,note").eq("festival_id",festivalId).gte("available_until",new Date().toISOString()).order("available_from").limit(50),
  db.from(shifts).select("id,studio_id,assigned_to,role,shift_start,shift_end,response_due_at,status,response_note,notes").eq("festival_id",festivalId).gte("shift_end",new Date().toISOString()).order("shift_start").limit(100),
  db.from(shifts).select("id,studio_id,assigned_to,role,shift_start,shift_end,response_due_at,status,response_note,notes").eq("festival_id",festivalId).eq("assigned_to",user.id).order("shift_start").limit(50)
 ]);
 if(ar.error)throw ar.error;if(sr.error)throw sr.error;if(vr.error)throw vr.error;
 const avail=ar.data||[],all=sr.data||[],mine=vr.data||[];
 $("#p563AvailabilityList").innerHTML=avail.length?avail.map(x=>'<div class="record"><div><strong>'+esc(staff.find(s=>s.user_id===x.user_id)?.display_name||(x.user_id===user.id?"Me":"Crew member"))+' · '+esc(x.availability_status)+'</strong><p>'+esc(new Date(x.available_from).toLocaleString())+' – '+esc(new Date(x.available_until).toLocaleString())+'</p><p>'+esc(x.note)+'</p></div></div>').join(""):'<p class="muted">No upcoming availability windows.</p>';
 $("#p563MyShifts").innerHTML=mine.length?mine.map(renderShift).join(""):'<p class="muted">No upcoming shifts assigned to you.</p>';
 $("#p563AllShifts").innerHTML=all.length?all.map(x=>'<div class="record"><div><strong>'+esc(staff.find(s=>s.user_id===x.assigned_to)?.display_name||"Crew member")+' · '+esc(x.role)+'</strong><p>'+esc(studios.find(s=>s.id===x.studio_id)?.name||"Studio")+' · '+esc(new Date(x.shift_start).toLocaleString())+' – '+esc(new Date(x.shift_end).toLocaleString())+'</p><p class="muted">'+esc(x.status)+' · respond by '+esc(new Date(x.response_due_at).toLocaleString())+'</p></div></div>').join(""):'<p class="muted">No shifts scheduled yet.</p>';
 $("#p563Status").textContent="Updated "+new Date().toLocaleTimeString()+" · "+all.length+" upcoming shifts";
 $("#p563MyShifts").querySelectorAll("[data-response]").forEach(b=>b.onclick=()=>respond(b.dataset.id,b.dataset.response));
}
function renderShift(x){return '<div class="record"><div><strong>'+esc(x.role)+' · '+esc(studios.find(s=>s.id===x.studio_id)?.name||"Studio")+'</strong><p>'+esc(new Date(x.shift_start).toLocaleString())+' – '+esc(new Date(x.shift_end).toLocaleString())+'</p><p class="muted">'+esc(x.status)+' · response due '+esc(new Date(x.response_due_at).toLocaleString())+'</p>'+(x.response_note?'<p>'+esc(x.response_note)+'</p>':'')+'</div>'+(x.status==="invited"?'<div><button class="btn small primary" data-id="'+x.id+'" data-response="confirmed">Confirm</button> <button class="btn small" data-id="'+x.id+'" data-response="declined">Decline</button></div>':"")+'</div>';}
async function respond(id,status){
 const r=await db.from(shifts).update({status,responded_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("assigned_to",user.id);
 if(r.error){$("#p563Status").textContent=r.error.message;return;}await refresh();
}
function subscribe(){
 if(channel)db.removeChannel(channel);
 channel=db.channel("cr-crew-shifts-"+festivalId).on("postgres_changes",{event:"*",schema:"public",table:shifts,filter:"festival_id=eq."+festivalId},()=>refresh().catch(()=>{})).on("postgres_changes",{event:"*",schema:"public",table:availability,filter:"festival_id=eq."+festivalId},()=>refresh().catch(()=>{})).subscribe();
}
document.addEventListener("DOMContentLoaded",init);if(document.readyState!=="loading")init();
window.addEventListener("beforeunload",()=>{if(channel&&db)db.removeChannel(channel);});
})();