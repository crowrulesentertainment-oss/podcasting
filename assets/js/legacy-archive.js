(() => {
 const db=window.crSupabase,root=document.querySelector("#legacyArchive");
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const params=new URLSearchParams(location.search),circleId=params.get("circle");
 let entries=[],group=null;
 const signed=async path=>{if(!path)return "";const {data}=await db.storage.from("podcast-group-media").createSignedUrl(path,3600);return data?.signedUrl||""};
 const date=v=>v?new Date(v).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}):"";
 function render(){
  const term=(root.querySelector("#archiveSearch").value||"").trim().toLowerCase();
  const year=root.querySelector("#archiveYear").value,decade=root.querySelector("#archiveDecade").value,type=root.querySelector("#archiveType").value;
  const rows=entries.filter(e=>(!year||String(new Date(e.at).getFullYear())===year)&&(!decade||Math.floor(new Date(e.at).getFullYear()/10)*10===Number(decade))&&(!type||e.kind===type)&&(!term||(e.title+" "+e.detail+" "+e.author).toLowerCase().includes(term)));
  root.querySelector("#archiveCount").textContent=rows.length+" of "+entries.length+" records";
  const now=new Date(),today=entries.filter(e=>{const d=new Date(e.at);return d.getMonth()===now.getMonth()&&d.getDate()===now.getDate()});
  const todayBox=root.querySelector("#todayInHistory");if(todayBox)todayBox.innerHTML=today.length?today.slice(0,5).map(e=>"<p><strong>"+esc(e.title)+"</strong> · "+esc(e.label)+" ("+new Date(e.at).getFullYear()+")</p>").join(""):"<p>No archived entry falls on today’s date yet. New memories will make this feature richer over time.</p>";
  root.querySelector("#archiveTimeline").innerHTML=rows.map(e=>'<article class="legacy-entry"><div class="legacy-entry-date">'+esc(date(e.at))+'</div><div class="legacy-entry-body"><small>'+esc(e.label)+(e.author?' · '+esc(e.author):'')+'</small><h3>'+esc(e.title)+'</h3>'+(e.image?'<img src="'+esc(e.image)+'" alt="'+esc(e.title)+'" loading="lazy">':'')+(e.detail?'<p>'+esc(e.detail)+'</p>':'')+(e.href?'<a class="text-link" href="'+esc(e.href)+'">Open yearbook ↗</a>':'')+'</div></article>').join("")||'<p class="social-empty">No history matches those filters.</p>';
 }
 async function init(){
  if(!db||!circleId){root.innerHTML='<p class="social-empty">Choose a group to open its legacy archive.</p>';return}
  root.innerHTML='<p class="social-empty">Gathering the group’s history…</p>';
  const auth=await db.auth.getUser(),user=auth.data?.user||null;
  const [groupRes,memRes,bookRes,eventRes,mileRes,recRes,foundersRes]=await Promise.all([
   db.from("podcast_community_circles").select("id,name,is_public,owner_id").eq("id",circleId).maybeSingle(),
   db.from("podcast_community_circle_memories").select("id,author_id,memory_kind,title,story,media_path,created_at").eq("circle_id",circleId).order("created_at",{ascending:false}).limit(1000),
   db.from("podcast_community_circle_yearbooks").select("id,year,title,introduction,status,visibility,share_token,published_at").eq("circle_id",circleId).order("year",{ascending:false}).limit(100),
   db.from("podcast_community_circle_events").select("id,title,description,event_type,starts_at,status").eq("circle_id",circleId).order("starts_at",{ascending:false}).limit(500),
   db.from("podcast_community_circle_milestones").select("id,member_threshold,member_count,achieved_at").eq("circle_id",circleId).order("achieved_at",{ascending:false}).limit(200),
   db.from("podcast_community_circle_recognitions").select("id,recipient_id,recognition_type,message,created_at").eq("circle_id",circleId).order("created_at",{ascending:false}).limit(500),
   user?db.from("podcast_community_circle_members").select("member_id,joined_at").eq("circle_id",circleId).order("joined_at",{ascending:true}).limit(5):Promise.resolve({data:[]})
  ]);
  group=groupRes.data;
  if(groupRes.error||!group){root.innerHTML='<section class="social-panel"><h1>Archive unavailable</h1><p>This group may be private or unavailable to your account.</p><a class="button button-outline" href="groups.html">Back to groups</a></section>';return}
  const membership=user?await db.from("podcast_community_circle_members").select("role").eq("circle_id",circleId).eq("member_id",user.id).maybeSingle():{data:null};
  const leader=!!user&&(group.owner_id===user.id||["owner","moderator"].includes(membership.data?.role));
  if(!group.is_public&&!membership.data){root.innerHTML='<section class="social-panel"><h1>Members-only archive</h1><p>Sign in and join this group to explore its history.</p><a class="button button-red" href="login.html">Sign in</a></section>';return}
  const memories=memRes.data||[],books=bookRes.data||[];
  const allowedBooks=books.filter(b=>b.status==="published"&&(b.visibility==="public"&&group.is_public||b.visibility==="members"&&membership.data)||leader);
  const ids=[...new Set([...memories.map(m=>m.author_id),...(recRes.data||[]).map(r=>r.recipient_id),...(foundersRes.data||[]).map(m=>m.member_id)])];
  const prof=ids.length?await db.from("community_profiles").select("id,display_name").in("id",ids):{data:[]};
  const names=new Map((prof.data||[]).map(p=>[p.id,p.display_name||"Member"]));
  const paths=[...new Set(memories.map(m=>m.media_path).filter(Boolean))],images=new Map();
  await Promise.all(paths.map(async p=>{const u=await signed(p);if(u)images.set(p,u)}));
  entries=[
   ...memories.map(m=>({at:m.created_at,kind:"memory",label:m.memory_kind.replaceAll("_"," "),title:m.title,detail:m.story,author:names.get(m.author_id)||"Group member",image:images.get(m.media_path)||""})),
   ...(eventRes.data||[]).map(e=>({at:e.starts_at,kind:"event",label:"Group event",title:e.title,detail:e.description||e.event_type||""})),
   ...(mileRes.data||[]).map(m=>({at:m.achieved_at,kind:"milestone",label:"Membership milestone",title:m.member_threshold+" members reached",detail:m.member_count+" members in the group"})),
   ...(recRes.data||[]).map(r=>({at:r.created_at,kind:"recognition",label:r.recognition_type.replaceAll("_"," "),title:r.recognition_type==="member_of_month"?"Member of the Month":"Member recognition",detail:r.message||"",author:names.get(r.recipient_id)||"Group member"})),
   ...allowedBooks.map(b=>({at:b.published_at||new Date(b.year,11,31).toISOString(),kind:"yearbook",label:"Annual yearbook",title:b.year+" · "+b.title,detail:b.introduction,href:"yearbook.html?id="+encodeURIComponent(b.share_token)})),
   ...(group.created_at?[{at:group.created_at,kind:"milestone",label:"Group founding",title:group.name+" was founded",detail:"The beginning of this community’s story."}]:[]),
   ...(membership.data?(foundersRes.data||[]).map(m=>({at:m.joined_at,kind:"founding-member",label:"Founding Flock",title:names.get(m.member_id)||"Founding member",detail:"Among the first five members to join this group."})):[])
  ].filter(e=>e.at).sort((a,b)=>new Date(b.at)-new Date(a.at));
  const years=[...new Set(entries.map(e=>new Date(e.at).getFullYear()).filter(Number.isFinite))].sort((a,b)=>b-a);\n  const decades=[...new Set(years.map(y=>Math.floor(y/10)*10))].sort((a,b)=>b-a);\n  const contributors=[...new Set(entries.map(e=>e.author).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  root.innerHTML='<section class="social-panel legacy-hero"><span class="eyebrow">CROWRULES COMMUNITY HISTORY</span><h1>'+esc(group.name)+' · Legacy Archive</h1><p class="social-muted">A searchable record of the stories, events, milestones, recognitions and yearbooks that shaped this group.</p><div class="social-actions"><a class="button button-outline" href="groups.html?circle='+encodeURIComponent(circleId)+'">← Back to group</a><span class="social-pill" id="archiveCount"></span><button class="button button-outline" id="archivePrint" type="button">Print / Save PDF</button><button class="button button-outline" id="archiveExport" type="button">Export history CSV</button></div></section><section class="social-panel legacy-today"><h2>This Day in Group History</h2><div id="todayInHistory"></div></section><section class="social-panel legacy-controls"><label>Search history<input id="archiveSearch" type="search" placeholder="Search stories, members, events…"></label><label>Year<select id="archiveYear"><option value="">All years</option>'+years.map(y=>'<option>'+y+'</option>').join("")+'</select></label><label>Decade<select id="archiveDecade"><option value="">All decades</option>'+decades.map(y=>'<option value="'+y+'">' +y+'s</option>').join("")+'</select></label><label>Record type<select id="archiveType"><option value="">Everything</option><option value="memory">Memories</option><option value="event">Events</option><option value="milestone">Milestones</option><option value="recognition">Recognitions</option><option value="yearbook">Yearbooks</option></select></label></section><section class="social-panel"><div class="legacy-timeline" id="archiveTimeline"></div></section>';
  ["#archiveSearch","#archiveYear","#archiveDecade","#archiveType"].forEach(s=>root.querySelector(s).addEventListener(s==="#archiveSearch"?"input":"change",render));
  render();
 }
 document.addEventListener("DOMContentLoaded",init);
})();