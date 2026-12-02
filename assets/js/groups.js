(() => {
 const db=window.crSupabase,root=document.querySelector("#groupsContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const say=(el,msg,kind="")=>{if(el){el.className="social-message "+(kind?"social-"+kind:"");el.textContent=msg}};
 const date=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const safeHttpUrl=value=>{try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:""}catch{return ""}};
 const categories=["General","Entertainment","Sports","Storytelling","Local & PNW","Music","Film & TV","Creators","Technology","Other"];
 const params=new URLSearchParams(location.search),selected=params.get("circle"),shareToken=params.get("invite");
 let me=null,profiles=new Map(),circles=[];
 async function init(){
  if(!root||!db)return;
  const auth=await db.auth.getUser();me=auth.data?.user||null;
  root.innerHTML='<section class="social-panel community-intro"><span class="eyebrow">CROWRULES PODCASTING · FIND YOUR PEOPLE</span><h1>Groups & Events</h1><p class="social-muted">Join creator circles, talk about the shows you love, collaborate with other members, and meet up for listening parties and community events.</p><div class="social-actions"><a class="button button-outline" href="community.html">Community feed</a><a class="button button-outline" href="notifications.html">Notifications</a></div></section><section class="social-panel" id="shareInviteNotice" hidden></section><section class="social-panel" id="myCircleInvites" hidden></section><section class="social-panel" id="groupDiscoveryInsights"><div class="groups-discovery-grid"><div><span class="eyebrow">PICKED FOR THE FLOCK</span><h2>Recommended groups</h2><div id="recommendedGroups"><p class="social-empty">Finding groups for you…</p></div></div><div><span class="eyebrow">HAPPENING NOW</span><h2>Trending discussions</h2><div id="trendingGroupPosts"><p class="social-empty">Finding active conversations…</p></div></div></div></section><section class="social-panel" id="groupDirectory"><div class="community-feed-head"><div><span class="eyebrow">THE FLOCK</span><h2>Discover groups</h2></div><span class="social-pill" id="groupCount">Loading</span></div><div class="groups-toolbar"><input id="groupSearch" type="search" placeholder="Search groups…" aria-label="Search groups"><select id="groupCategory" aria-label="Filter by category"><option value="">All categories</option>'+categories.map(c=>'<option>'+esc(c)+'</option>').join("")+'</select></div><div id="groupCards" class="groups-grid"><div class="social-empty">Loading groups…</div></div></section><section class="social-panel" id="groupCreatePanel"></section><section class="social-panel" id="upcomingEvents"><div class="community-feed-head"><div><span class="eyebrow">UPCOMING</span><h2>Upcoming community events</h2></div></div><div id="eventCards"><div class="social-empty">Loading events…</div></div></section><section class="social-panel" id="groupDetail" hidden></section>';
  renderCreateForm();await loadCircles();await loadGroupDiscovery();await loadEvents();await loadMyInvites();let inviteCircle=null;if(shareToken){if(!me){const notice=$("#shareInviteNotice");notice.hidden=false;notice.innerHTML='<span class="eyebrow">YOU ARE INVITED</span><h2>Join this CrowRules group</h2><p class="social-muted">Sign in to accept this invitation. After signing in, reopen the invitation link to complete joining.</p><a class="button button-red" href="login.html">Sign in to accept</a>';}else{const notice=$("#shareInviteNotice");notice.hidden=false;notice.innerHTML='<p class="social-muted">Checking your group invitation…</p>';const accepted=await db.rpc("accept_circle_share_invite",{p_token:shareToken});if(accepted.error){notice.innerHTML='<span class="eyebrow">INVITATION STATUS</span><p class="social-message social-error">'+esc(accepted.error.message)+'</p>';}else{inviteCircle=accepted.data;notice.innerHTML='<span class="eyebrow">INVITATION ACCEPTED</span><h2>Welcome to the group!</h2><p class="social-muted">You are now a member. Take a look around and introduce yourself.</p>';history.replaceState({}, "", "groups.html?circle="+encodeURIComponent(inviteCircle));}}}
  $("#groupSearch").addEventListener("input",renderCards);$("#groupCategory").addEventListener("change",renderCards);
  if(inviteCircle||selected){const target=circles.find(c=>c.id===(inviteCircle||selected));if(target)await openCircle(target);else $("#groupDetail").innerHTML='<div class="social-empty">That group could not be found or is not available to this account.</div>';}
 }
 const $=s=>root.querySelector(s);
 async function loadCircles(){
  const {data,error}=await db.from("podcast_community_circles").select("id,owner_id,name,description,category,is_public,is_featured,community_rules,branch_key,created_at").order("is_featured",{ascending:false}).in("branch_key",["community","podcasting"]).order("created_at",{ascending:false}).limit(100);
  if(error){$("#groupCards").innerHTML='<div class="social-empty">Groups could not load: '+esc(error.message)+'</div>';return}
  circles=data||[];$("#groupCount").textContent=circles.length+" groups";renderCards();
 }
 function renderCards(){
  const term=$("#groupSearch").value.trim().toLowerCase(),cat=$("#groupCategory").value;
  const rows=circles.filter(c=>(!cat||c.category===cat)&&(!term||(c.name+" "+c.description+" "+c.category).toLowerCase().includes(term)));
  $("#groupCards").innerHTML=rows.map(c=>'<article class="group-card '+(c.is_featured?'is-featured':'')+'"><div class="group-card-top"><span class="social-pill">'+esc(c.category)+'</span>'+(c.is_featured?'<span class="group-featured">FEATURED</span>':'')+'</div><h3>'+esc(c.name)+'</h3><p>'+esc(c.description||"A CrowRules community circle.")+'</p><div class="group-card-foot"><span class="social-muted">'+(c.is_public?"Public group":"Private group")+'</span><a class="button button-outline button-small" href="groups.html?circle='+encodeURIComponent(c.id)+'">Open group ↗</a></div></article>').join("")||'<div class="social-empty">No groups match that search. Try another category or create a group.</div>';
 }

 async function loadGroupDiscovery(){
  const rec=$("#recommendedGroups"),trend=$("#trendingGroupPosts");if(!rec||!trend)return;
  const publicGroups=circles.filter(c=>c.is_public===true);
  let myIds=new Set(),myCategories=new Set();
  if(me){const {data:mine}=await db.from("podcast_community_circle_members").select("circle_id").eq("member_id",me.id).limit(300);myIds=new Set((mine||[]).map(x=>x.circle_id));circles.filter(c=>myIds.has(c.id)).forEach(c=>myCategories.add(c.category));}
  const picks=publicGroups.filter(c=>!myIds.has(c.id)).sort((a,b)=>(Number(b.is_featured)-Number(a.is_featured))+(Number(myCategories.has(b.category))-Number(myCategories.has(a.category)))).slice(0,4);
  rec.innerHTML=picks.map(c=>'<article class="group-discovery-item"><div><span class="social-pill">'+esc(c.category)+'</span><h3>'+esc(c.name)+'</h3><p>'+esc((c.description||"A CrowRules community circle.").slice(0,140))+'</p><a class="text-link" href="groups.html?circle='+encodeURIComponent(c.id)+'">Explore group ↗</a></div><button class="button button-outline button-small" type="button" data-share-circle="'+esc(c.id)+'">Share</button></article>').join("")||'<p class="social-muted">You are already connected to every listed public group. Browse the directory for more circles.</p>';
  const groupNames=new Map(publicGroups.map(c=>[c.id,c.name])),groupIds=publicGroups.map(c=>c.id);
  if(!groupIds.length){trend.innerHTML='<p class="social-muted">Public group discussions will appear here as conversations get going.</p>';return}
  const {data:posts,error}=await db.from("podcast_community_circle_posts").select("id,circle_id,body,created_at,post_type").in("circle_id",groupIds).is("deleted_at",null).gte("created_at",new Date(Date.now()-14*86400000).toISOString()).order("created_at",{ascending:false}).limit(100);
  if(error){trend.innerHTML='<p class="social-muted">Trending discussions are temporarily unavailable.</p>';return}
  const postIds=(posts||[]).map(p=>p.id),{data:replies}=postIds.length?await db.from("podcast_community_circle_replies").select("post_id").in("post_id",postIds).limit(1000):{data:[]};
  const replyCounts=new Map();(replies||[]).forEach(r=>replyCounts.set(r.post_id,(replyCounts.get(r.post_id)||0)+1));
  const ranked=(posts||[]).map(p=>({...p,replyCount:replyCounts.get(p.id)||0})).sort((a,b)=>b.replyCount-a.replyCount||new Date(b.created_at)-new Date(a.created_at)).slice(0,5);
  trend.innerHTML=ranked.map(p=>'<article class="trending-group-item"><div class="trending-group-meta"><strong>'+esc(groupNames.get(p.circle_id)||"Public group")+'</strong><span class="social-muted">'+p.replyCount+' '+(p.replyCount===1?"reply":"replies")+'</span></div><p>'+esc(p.body.slice(0,180))+(p.body.length>180?"…":"")+'</p><a class="text-link" href="groups.html?circle='+encodeURIComponent(p.circle_id)+'#circle-post-'+encodeURIComponent(p.id)+'">Join the conversation ↗</a></article>').join("")||'<p class="social-muted">No recent discussions yet. Start a conversation in a group.</p>';
  document.querySelectorAll("[data-share-circle]").forEach(btn=>btn.addEventListener("click",async()=>{const c=circles.find(x=>x.id===btn.dataset.shareCircle);if(!c)return;const url=new URL("groups.html?circle="+encodeURIComponent(c.id),location.href).href;try{if(navigator.share)await navigator.share({title:"Join "+c.name+" on CrowRules Podcasting",text:c.description||"Explore this CrowRules group.",url});else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);btn.textContent="Link copied";}else{window.prompt("Copy this group link:",url)}}catch(err){if(err?.name!=="AbortError")btn.textContent="Share unavailable"}}));
 }

 function renderCreateForm(){
  const panel=$("#groupCreatePanel");
  if(!me){panel.innerHTML='<span class="eyebrow">START SOMETHING</span><h2>Create a group</h2><p class="social-muted">Sign in to start a circle for a show, a shared interest, or a creative collaboration.</p><a class="button button-red" href="login.html">Log in to create a group</a>';return}
  panel.innerHTML='<span class="eyebrow">BUILD YOUR COMMUNITY</span><h2>Create a group</h2><p class="social-muted">Start a space for listeners and creators to connect.</p><form id="createGroupForm" class="group-form"><label class="social-field">Group name<input name="name" minlength="3" maxlength="70" required placeholder="e.g. Independent Podcast Creators"></label><label class="social-field">Description<textarea name="description" maxlength="500" required placeholder="What brings this group together?"></textarea></label><label class="social-field">Category<select name="category" required>'+categories.map(c=>'<option>'+esc(c)+'</option>').join("")+'</select></label><label class="social-field">Community guidelines<textarea name="community_rules" maxlength="3000" placeholder="Optional group guidelines…"></textarea></label><label class="social-check"><input type="checkbox" name="is_public" checked> Public group — anyone can discover and join</label><button class="button button-red" type="submit">Create group</button><p id="createGroupMessage" class="social-message" aria-live="polite"></p></form>';
  $("#createGroupForm").addEventListener("submit",async ev=>{ev.preventDefault();const form=ev.currentTarget,data=new FormData(form),btn=form.querySelector("button");btn.disabled=true;
   const payload={owner_id:me.id,name:String(data.get("name")||"").trim(),description:String(data.get("description")||"").trim(),category:String(data.get("category")||"General"),is_public:data.get("is_public")==="on",is_featured:false,community_rules:String(data.get("community_rules")||"").trim(),branch_key:"podcasting"};
   const {data:created,error}=await db.from("podcast_community_circles").insert(payload).select("id").single();
   if(error){btn.disabled=false;say($("#createGroupMessage"),error.message,"error");return}
   const {error:joinError}=await db.from("podcast_community_circle_members").insert({circle_id:created.id,member_id:me.id,role:"owner"});
   btn.disabled=false;if(joinError){say($("#createGroupMessage"),"Group created, but owner membership needs attention: "+joinError.message,"error");await loadCircles();return}
   location.href="groups.html?circle="+encodeURIComponent(created.id);
  });
 }
 async function openCircle(circle){
  const panel=$("#groupDetail");panel.hidden=false;panel.scrollIntoView({behavior:"smooth",block:"start"});
  panel.innerHTML='<div class="social-empty">Opening '+esc(circle.name)+'…</div>';
  let membership=null;
  if(me){const {data}=await db.from("podcast_community_circle_members").select("role,joined_at").eq("circle_id",circle.id).eq("member_id",me.id).maybeSingle();membership=data}
  const isMember=!!membership,canHost=["owner","moderator"].includes(membership?.role);
  const joinMarkup=!me?'<a class="button button-red" href="login.html">Log in to join</a>':isMember?'<span class="social-pill">Member · '+esc(membership.role)+'</span>':'<button class="button button-red" id="joinGroup">Join this group</button>';
  panel.innerHTML='<div class="group-detail-head"><div><span class="eyebrow">'+esc(circle.category)+' · '+(circle.is_public?"PUBLIC CIRCLE":"PRIVATE CIRCLE")+'</span><h2>'+esc(circle.name)+'</h2><p class="social-muted">'+esc(circle.description||"")+'</p></div><a class="text-link" href="groups.html">← All groups</a></div><div class="social-actions">'+joinMarkup+'</div>'+(isMember&&membership?.joined_at&&Date.now()-new Date(membership.joined_at).getTime()<7*86400000?'<section class="group-welcome"><span class="eyebrow">YOUR FIRST WEEK</span><h3>Welcome to the flock</h3><p>Here are a few easy ways to get involved in '+esc(circle.name)+'.</p><ol><li><a href="#circleGuidelines">Read the group guidelines</a></li><li><a href="#circleComposer">Introduce yourself</a></li><li><a href="#circleEvents">Find an upcoming event</a></li><li><a href="#circlePosts">Join a conversation</a></li></ol></section>':"")+'<div id="groupActionMessage" class="social-message" aria-live="polite"></div><div class="groups-detail-grid"><section><div class="group-section-heading"><h3>Group discussions & pinned announcements</h3><span class="social-pill" id="circleLiveStatus">Live updates connecting…</span></div><div id="circleComposer"></div><div id="circlePosts"><div class="social-empty">Loading discussions…</div></div></section><aside><div class="group-section-heading"><h3>Group events</h3></div><div id="circleEvents"><div class="social-empty">Loading events…</div></div><div id="circleEventComposer"></div><div class="group-section-heading"><h3>Group activity</h3></div><div id="circleActivity"></div><div class="group-section-heading"><h3>Growth & achievements</h3></div><div id="circleGrowth"></div><div class="group-section-heading"><h3>Collaboration & shared resources</h3></div><div id="circleCollaboration"></div><div class="group-section-heading"><h3>Group members</h3></div><div id="circleMembers"></div><div id="circleInviteTools"></div><div class="community-guidelines" id="circleGuidelines"><strong>Group guidelines</strong><p>'+esc(circle.community_rules||"Be respectful, stay on topic, and help make this a welcoming place for every voice.")+'</p></div></aside></div>';
  $("#joinGroup")?.addEventListener("click",async ev=>{const btn=ev.currentTarget;btn.disabled=true;const {error}=await db.from("podcast_community_circle_members").insert({circle_id:circle.id,member_id:me.id,role:"member"});if(error){btn.disabled=false;say($("#groupActionMessage"),error.message,"error");return}say($("#groupActionMessage"),"You joined "+circle.name+".","success");await openCircle(circle)});
  const composer=$("#circleComposer");
  if(isMember){composer.innerHTML='<form id="circlePostForm" class="group-form">'+(canHost?'<label class="social-field">Post type<select name="post_type"><option value="discussion">Group discussion</option><option value="announcement">Group announcement</option></select></label>':"")+'<label class="social-field">Start a discussion<textarea name="body" maxlength="3000" required placeholder="Share an idea, ask a question, or start a conversation…"></textarea></label><button class="button button-red" type="submit">Post to group</button><p id="circlePostMessage" class="social-message"></p></form>';$("#circlePostForm").addEventListener("submit",async ev=>{ev.preventDefault();const data=new FormData(ev.currentTarget),body=String(data.get("body")||"").trim();if(!body)return;const postType=canHost&&data.get("post_type")==="announcement"?"announcement":"discussion";const btn=ev.currentTarget.querySelector("button");btn.disabled=true;const {error}=await db.from("podcast_community_circle_posts").insert({circle_id:circle.id,author_id:me.id,body,post_type:postType});btn.disabled=false;if(error){say($("#circlePostMessage"),error.message,"error");return}ev.currentTarget.reset();say($("#circlePostMessage"),postType==="announcement"?"Your group announcement is posted.":"Your discussion is posted.","success");await loadPosts(circle.id,isMember,canHost)});}else composer.innerHTML='<p class="social-muted">Join this group to start a discussion or reply to members.</p>';
  await loadPosts(circle.id,isMember,canHost);
  await loadCircleEvents(circle.id,isMember,canHost);
  if(canHost)renderEventForm(circle.id);
  await loadCircleActivity(circle.id,canHost);
  await loadCollaborations(circle.id,isMember);
  await loadCircleMembers(circle.id,isMember);
  if(me&&isMember)renderCircleInviteTools(circle.id,canHost);
  await loadCircleGrowth(circle.id,canHost,circle.created_at);
  subscribeCircle(circle.id,isMember,canHost);
 }


 let circleChannel=null;
 async function loadMyInvites(){
  const box=$("#myCircleInvites");if(!box||!me)return;
  const {data:invites,error}=await db.from("podcast_community_circle_invites").select("id,circle_id,inviter_id,created_at").eq("invitee_id",me.id).eq("status","pending").order("created_at",{ascending:false}).limit(30);
  if(error||!invites?.length){box.hidden=true;return}
  const inviterIds=[...new Set(invites.map(i=>i.inviter_id))];
  const {data:profiles}=await db.from("community_profiles").select("id,display_name").in("id",inviterIds);
  const pmap=new Map((profiles||[]).map(p=>[p.id,p.display_name]));
  box.hidden=false;box.innerHTML='<div class="community-feed-head"><div><span class="eyebrow">YOUR INVITATIONS</span><h2>Private group invitations</h2></div><span class="social-pill">'+invites.length+' pending</span></div>'+invites.map(i=>'<article class="circle-invite-card"><div><strong>Private CrowRules group</strong><p class="social-muted">You have been invited to join a private group.</p><small class="social-muted">Invited by '+esc(pmap.get(i.inviter_id)||"A group owner")+' · '+esc(date(i.created_at))+'</small></div><div class="social-actions"><button class="button button-red button-small" data-accept-invite="'+esc(i.id)+'" data-circle="'+esc(i.circle_id)+'">Accept</button><button class="button button-outline button-small" data-decline-invite="'+esc(i.id)+'">Decline</button></div></article>').join("");
  box.querySelectorAll("[data-accept-invite]").forEach(btn=>btn.addEventListener("click",async()=>{
   btn.disabled=true;const inviteId=btn.dataset.acceptInvite,circleId=btn.dataset.circle;
   const {error:updateError}=await db.from("podcast_community_circle_invites").update({status:"accepted",responded_at:new Date().toISOString()}).eq("id",inviteId).eq("invitee_id",me.id).eq("status","pending");
   if(updateError){btn.disabled=false;return}
   const {error:joinError}=await db.from("podcast_community_circle_members").insert({circle_id:circleId,member_id:me.id,role:"member"});
   if(joinError&& !/duplicate|unique/i.test(joinError.message)){btn.disabled=false;btn.title=joinError.message;return}
   await loadMyInvites();let circle=circles.find(c=>c.id===circleId);if(!circle){const found=await db.from("podcast_community_circles").select("id,owner_id,name,description,category,is_public,is_featured,community_rules,branch_key,created_at").eq("id",circleId).maybeSingle();circle=found.data;}if(circle)await openCircle(circle);
  }));
  box.querySelectorAll("[data-decline-invite]").forEach(btn=>btn.addEventListener("click",async()=>{
   btn.disabled=true;const {error}=await db.from("podcast_community_circle_invites").update({status:"declined",responded_at:new Date().toISOString()}).eq("id",btn.dataset.declineInvite).eq("invitee_id",me.id).eq("status","pending");
   if(error){btn.disabled=false;btn.title=error.message;return}await loadMyInvites();
  }));
 }
 async function loadCircleMembers(circleId,isMember){
  const box=$("#circleMembers");if(!box)return;
  if(!isMember){box.innerHTML='<p class="social-muted">Join this group to view its member directory.</p>';return}
  const {data:members,error}=await db.from("podcast_community_circle_members").select("member_id,role,joined_at").eq("circle_id",circleId).order("joined_at",{ascending:true}).limit(250);
  if(error){box.innerHTML='<p class="social-muted">Member directory is not available: '+esc(error.message)+'</p>';return}
  const ids=(members||[]).map(m=>m.member_id);
  const {data:profiles}=ids.length?await db.from("community_profiles").select("id,display_name,username,avatar_url,member_type,is_public").in("id",ids):{data:[]};
  const map=new Map((profiles||[]).map(p=>[p.id,p]));
  const memberCards=(members||[]).map(m=>{
   const p=map.get(m.member_id),label=p?.display_name||(m.member_id===me?.id?"You":"Member with private profile");
   const avatar=p?.avatar_url&&safeHttpUrl(p.avatar_url)?'<img src="'+esc(p.avatar_url)+'" alt="" loading="lazy">':'<span class="circle-member-avatar-fallback">'+esc((label||"M").slice(0,1).toUpperCase())+'</span>';
   return '<article class="circle-member-card">'+avatar+'<div><strong>'+esc(label)+'</strong><span class="social-muted">'+esc(m.role)+(p?.member_type?' · '+esc(p.member_type):'')+'</span>'+(p?.is_public&&p?.username?'<a class="text-link" href="member.html?id='+encodeURIComponent(m.member_id)+'">View profile</a>':'')+'</div></article>';
  }).join("");
  box.innerHTML=memberCards?'<div class="circle-member-grid">'+memberCards+'</div>':'<p class="social-muted">No members yet.</p>';
 }

 async function loadCircleGrowth(circleId,canHost=false,createdAt=null){
  const box=$("#circleGrowth");if(!box)return;
  const [milestonesResult,referralsResult,campaignResult]=await Promise.all([
   db.from("podcast_community_circle_milestones").select("milestone_key,member_threshold,member_count,achieved_at").eq("circle_id",circleId).order("member_threshold",{ascending:true}),
   db.from("podcast_community_circle_referrals").select("referrer_id").eq("circle_id",circleId),
   db.from("podcast_community_circle_growth_campaigns").select("id,title,target_members,starts_at,ends_at,status").eq("circle_id",circleId).eq("status","active").order("created_at",{ascending:false}).limit(1).maybeSingle()
  ]);
  const milestones=milestonesResult.data||[],referrals=referralsResult.data||[];
  const counts=new Map();referrals.forEach(r=>counts.set(r.referrer_id,(counts.get(r.referrer_id)||0)+1));
  const leaders=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5),leaderIds=leaders.map(x=>x[0]);
  const {data:profiles}=leaderIds.length?await db.from("community_profiles").select("id,display_name").in("id",leaderIds):{data:[]};
  const names=new Map((profiles||[]).map(p=>[p.id,p.display_name||"Member"]));
  let campaignMarkup='<p class="social-muted">No active growth challenge right now.</p>';
  const campaign=campaignResult.data;
  if(campaign){
   const [joined]=await Promise.all([db.from("podcast_community_circle_members").select("member_id",{count:"exact",head:true}).eq("circle_id",circleId).gte("joined_at",campaign.starts_at).lte("joined_at",campaign.ends_at)]);
   const progress=joined.count||0,pct=Math.min(100,Math.round(progress/campaign.target_members*100));
   campaignMarkup='<article class="circle-growth-campaign"><span class="eyebrow">GROUP GROWTH CHALLENGE</span><h4>'+esc(campaign.title)+'</h4><div class="circle-growth-progress"><span style="width:'+pct+'%"></span></div><p class="social-muted">'+progress+' of '+campaign.target_members+' new members · '+pct+'% · ends '+esc(date(campaign.ends_at))+'</p></article>';
  }
  const founded=createdAt?new Date(createdAt):null,now=new Date();let anniversaryMarkup="";
  if(founded&&!Number.isNaN(founded.getTime())){let next=new Date(now.getFullYear(),founded.getMonth(),founded.getDate());if(next<now)next.setFullYear(next.getFullYear()+1);const days=Math.ceil((next-now)/86400000);anniversaryMarkup='<p class="circle-anniversary"><strong>🎉 Group anniversary</strong><span>Founded '+esc(date(founded.toISOString()))+' · '+(days===0?'Celebrating today!':days+' days until the next anniversary')+'</span></p>';}
  const formMarkup=canHost?'<form id="circleGrowthCampaignForm" class="group-form"><h4>Launch a growth challenge</h4><label class="social-field">Challenge title<input name="title" maxlength="80" minlength="3" required placeholder="Invite 25 new members"></label><label class="social-field">New-member goal<input name="target" type="number" min="2" max="5000" value="25" required></label><label class="social-field">Challenge ends<input name="ends" type="date" required></label><button class="button button-outline button-small" type="submit">Start challenge</button><p id="circleGrowthCampaignMessage" class="social-message"></p></form>':'';
  box.innerHTML='<section class="circle-growth-panel">'+anniversaryMarkup+'<div class="group-section-heading"><h4>Membership milestones</h4></div><div class="circle-milestone-grid">'+[10,25,50,100,500].map(n=>{const hit=milestones.find(m=>m.member_threshold===n);return '<div class="circle-milestone '+(hit?'is-earned':'')+'"><strong>'+(hit?'✓':'○')+'</strong><b>'+n+'</b><span>members</span>'+(hit?'<small>Reached '+esc(date(hit.achieved_at))+'</small>':'<small>Not reached yet</small>')+'</div>'}).join('')+'</div><h4>Member referral leaderboard</h4>'+(leaders.length?'<ol class="circle-referral-leaders">'+leaders.map(([id,count])=>'<li><span>'+esc(names.get(id)||"Member")+'</span><strong>'+count+' joins</strong></li>').join('')+'</ol>':'<p class="social-muted">Share a group invitation link to appear on the referral leaderboard.</p>')+campaignMarkup+formMarkup+'</section>';
  $("#circleGrowthCampaignForm")?.addEventListener("submit",async ev=>{
   ev.preventDefault();const data=new FormData(ev.currentTarget),title=String(data.get("title")||"").trim(),target=Number(data.get("target")),endDate=String(data.get("ends")||"");
   if(!endDate||new Date(endDate+"T23:59:59")<=new Date()){say($("#circleGrowthCampaignMessage"),"Choose a future end date.","error");return}
   const {error}=await db.from("podcast_community_circle_growth_campaigns").insert({circle_id:circleId,created_by:me.id,title,target_members:target,starts_at:new Date().toISOString(),ends_at:new Date(endDate+"T23:59:59").toISOString(),status:"active"});
   if(error){say($("#circleGrowthCampaignMessage"),error.message,"error");return}
   say($("#circleGrowthCampaignMessage"),"Your group growth challenge is live.","success");await loadCircleGrowth(circleId,canHost);
  });
 }
 function renderCircleInviteTools(circleId,canHost=false){
  const box=$("#circleInviteTools");if(!box)return;
  box.innerHTML='<details class="circle-invite-tools"><summary>Invite members & manage share links</summary><p class="social-muted">Search public member profiles to send a private invitation, or create a shareable link that anyone with the link can use to join this group. Your links are tracked on the group referral leaderboard.</p><form id="circleShareInviteForm" class="group-form"><label class="social-field">Link expires<select name="expiry"><option value="1">In 24 hours</option><option value="7" selected>In 7 days</option><option value="30">In 30 days</option></select></label><label class="social-field">Maximum uses<select name="max_uses"><option value="1">1 member</option><option value="5">5 members</option><option value="25" selected>25 members</option><option value="">Unlimited uses</option></select></label><button class="button button-red" type="submit">Create invitation link</button><p id="circleShareInviteMessage" class="social-message"></p></form><div id="circleShareInviteList"></div>'+(canHost?'<hr><form id="circleInviteSearch" class="group-form"><label class="social-field">Search public members<input name="term" maxlength="50" required placeholder="Search by display name"></label><button class="button button-outline" type="submit">Search members</button><p id="circleInviteMessage" class="social-message"></p></form><div id="circleInviteResults"></div>':'')+'</details>';
  async function loadShareLinks(){
   const list=$("#circleShareInviteList");if(!list)return;
   const {data,error}=await db.from("podcast_community_circle_share_invites").select("id,invite_token,max_uses,uses_count,expires_at,revoked_at,created_at").eq("circle_id",circleId).order("created_at",{ascending:false}).limit(20);
   if(error){list.innerHTML='<p class="social-muted">Share links could not load: '+esc(error.message)+'</p>';return}
   list.innerHTML='<h4>Shareable invitation links</h4>'+((data||[]).map(inv=>{
    const url=new URL("groups.html?invite="+encodeURIComponent(inv.invite_token),location.href).href;
    const inactive=inv.revoked_at||new Date(inv.expires_at)<=new Date()||(inv.max_uses!==null&&inv.uses_count>=inv.max_uses);
    return '<article class="circle-share-link"><div><strong>'+(inactive?'Inactive invitation':'Active invitation')+'</strong><p class="social-muted">'+inv.uses_count+' uses'+(inv.max_uses===null?' · no use limit':' / '+inv.max_uses+' uses')+' · expires '+esc(date(inv.expires_at))+'</p><code>'+esc(url)+'</code></div><div class="social-actions">'+(!inactive?'<button class="button button-outline button-small" type="button" data-copy-share="'+esc(inv.id)+'">Copy link</button><button class="button button-outline button-small" type="button" data-revoke-share="'+esc(inv.id)+'">Revoke</button>':'<span class="social-pill">Unavailable</span>')+'</div></article>';
   }).join("")||'<p class="social-muted">No share links yet.</p>');
   list.querySelectorAll("[data-copy-share]").forEach(btn=>btn.addEventListener("click",async()=>{const inv=data.find(x=>x.id===btn.dataset.copyShare);if(!inv)return;const url=new URL("groups.html?invite="+encodeURIComponent(inv.invite_token),location.href).href;try{await navigator.clipboard.writeText(url);btn.textContent="Copied";}catch{window.prompt("Copy this invitation link:",url);}}));
   list.querySelectorAll("[data-revoke-share]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const {error}=await db.from("podcast_community_circle_share_invites").update({revoked_at:new Date().toISOString()}).eq("id",btn.dataset.revokeShare).is("revoked_at",null);if(error){btn.disabled=false;btn.title=error.message;return}await loadShareLinks();}));
  }
  $("#circleShareInviteForm").addEventListener("submit",async ev=>{
   ev.preventDefault();const data=new FormData(ev.currentTarget),expiry=Number(data.get("expiry")),uses=String(data.get("max_uses")||"");
   const token=crypto.randomUUID(),expiresAt=new Date(Date.now()+expiry*86400000).toISOString();
   const {error}=await db.from("podcast_community_circle_share_invites").insert({circle_id:circleId,created_by:me.id,invite_token:token,max_uses:uses?Number(uses):null,expires_at:expiresAt});
   if(error){say($("#circleShareInviteMessage"),error.message,"error");return}
   say($("#circleShareInviteMessage"),"Shareable invitation link created.","success");await loadShareLinks();
  });
  if(canHost)$("#circleInviteSearch").addEventListener("submit",async ev=>{
   ev.preventDefault();const term=String(new FormData(ev.currentTarget).get("term")||"").trim();if(term.length<2){say($("#circleInviteMessage"),"Enter at least two characters.","error");return}
   const {data,error}=await db.from("community_profiles").select("id,display_name,username,member_type").eq("is_public",true).neq("id",me.id).ilike("display_name","%"+term+"%").limit(12);
   if(error){say($("#circleInviteMessage"),error.message,"error");return}
   const {data:existing}=await db.from("podcast_community_circle_invites").select("invitee_id,status").eq("circle_id",circleId);
   const invited=new Set((existing||[]).filter(x=>x.status==="pending").map(x=>x.invitee_id));
   const {data:members}=await db.from("podcast_community_circle_members").select("member_id").eq("circle_id",circleId);
   const joined=new Set((members||[]).map(x=>x.member_id));
   $("#circleInviteResults").innerHTML=(data||[]).map(p=>'<div class="circle-invite-result"><span><strong>'+esc(p.display_name)+'</strong><small class="social-muted">'+esc(p.username?'@'+p.username:p.member_type||"Member")+'</small></span>'+(joined.has(p.id)?'<span class="social-pill">Already a member</span>':invited.has(p.id)?'<span class="social-pill">Invitation pending</span>':'<button class="button button-red button-small" data-invite-user="'+esc(p.id)+'">Invite</button>')+'</div>').join("")||'<p class="social-muted">No public profiles matched that name.</p>';
   $("#circleInviteResults").querySelectorAll("[data-invite-user]").forEach(button=>button.addEventListener("click",async()=>{
    button.disabled=true;const {error:inviteError}=await db.from("podcast_community_circle_invites").insert({circle_id:circleId,inviter_id:me.id,invitee_id:button.dataset.inviteUser,status:"pending"});
    if(inviteError){button.disabled=false;say($("#circleInviteMessage"),inviteError.message,"error");return}
    button.replaceWith(Object.assign(document.createElement("span"),{className:"social-pill",textContent:"Invitation sent"}));say($("#circleInviteMessage"),"Invitation sent. The member will see it in Groups & Events.","success");
   }));
  });
  loadShareLinks();
}
function subscribeCircle(circleId,isMember,canHost){
  if(circleChannel){db.removeChannel(circleChannel);circleChannel=null}
  if(!me||!isMember||!db.channel)return;
  circleChannel=db.channel("circle-live-"+circleId)
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_posts",filter:"circle_id=eq."+circleId},()=>loadPosts(circleId,true,canHost))
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_replies",filter:"circle_id=eq."+circleId},()=>{loadPosts(circleId,true,canHost);loadCircleActivity(circleId,canHost)})
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_post_reactions",filter:"circle_id=eq."+circleId},()=>loadPosts(circleId,true,canHost))
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_members",filter:"circle_id=eq."+circleId},()=>loadCircleMembers(circleId,true))
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_events",filter:"circle_id=eq."+circleId},()=>loadCircleEvents(circleId,true,canHost))
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_collaborations",filter:"circle_id=eq."+circleId},()=>loadCollaborations(circleId,true))
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_community_circle_collaboration_votes",filter:"circle_id=eq."+circleId},()=>loadCollaborations(circleId,true))
   .subscribe(status=>{const label=$("#circleLiveStatus");if(!label)return;label.textContent=status==="SUBSCRIBED"?"Live updates connected":status==="CHANNEL_ERROR"?"Live updates unavailable":status==="TIMED_OUT"?"Live updates timed out":status==="CLOSED"?"Live updates disconnected":"Live updates connecting…";});
 }

 async function loadCollaborations(circleId,isMember){
  const box=$("#circleCollaboration");if(!box)return;
  if(!isMember){box.innerHTML='<p class="social-muted">Join this group to share project ideas, useful resources, and community polls.</p>';return}
  const {data:items,error}=await db.from("podcast_community_circle_collaborations").select("id,author_id,content_type,title,body,poll_options,status,creator_response,created_at").eq("circle_id",circleId).order("created_at",{ascending:false}).limit(50);
  if(error){box.innerHTML='<div class="social-empty">Collaboration board could not load: '+esc(error.message)+'</div>';return}
  const rows=items||[],ids=rows.map(x=>x.id);
  const {data:votes}=ids.length?await db.from("podcast_community_circle_collaboration_votes").select("collaboration_id,voter_id,choice").eq("circle_id",circleId).in("collaboration_id",ids):{data:[]};
  const mine=new Map((votes||[]).filter(v=>v.voter_id===me.id).map(v=>[v.collaboration_id,v.choice]));
  const counts=new Map();(votes||[]).forEach(v=>{const k=v.collaboration_id+"|"+v.choice;counts.set(k,(counts.get(k)||0)+1)});
  const profilesById=[...new Set(rows.map(x=>x.author_id))];
  const {data:authors}=profilesById.length?await db.from("community_profiles").select("id,display_name").in("id",profilesById):{data:[]};
  const authorMap=new Map((authors||[]).map(p=>[p.id,p.display_name||"Community member"]));
  const cards=rows.map(item=>{
   const kind=item.content_type==="poll"?"Poll":item.content_type==="resource"?"Resource":"Project idea";
   let extra="";
   if(item.content_type==="poll"){
    const options=Array.isArray(item.poll_options)?item.poll_options:[];
    extra='<div class="circle-poll-options">'+options.map(option=>{const choice=String(option),count=counts.get(item.id+"|"+choice)||0,selected=mine.get(item.id)===choice,own=item.author_id===me.id;return '<button type="button" class="circle-poll-option '+(selected?"is-selected":"")+'" data-poll="'+esc(item.id)+'" data-choice="'+esc(choice)+'" '+(mine.has(item.id)||own?"disabled":"")+'><span>'+esc(choice)+'</span><strong>'+count+'</strong></button>'}).join("")+'</div><p class="social-muted circle-poll-note">'+(own?"Poll authors cannot vote on their own poll.":mine.has(item.id)?"Your vote is recorded.":"Choose an option to vote.")+'</p>';
   }else if(item.content_type==="resource"){
    const url=safeHttpUrl(item.body);
    extra=url?'<p><a class="text-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open shared resource ↗</a></p>':'<p class="circle-collab-body">'+esc(item.body)+'</p>';
   }else extra='<p class="circle-collab-body">'+esc(item.body)+'</p>';
   return '<article class="circle-collab-card" data-kind="'+esc(item.content_type)+'"><div class="circle-collab-meta"><span class="social-pill">'+kind+'</span><span class="social-muted">'+esc(authorMap.get(item.author_id)||"Member")+' · '+esc(date(item.created_at))+'</span></div><h4>'+esc(item.title)+'</h4>'+extra+(item.creator_response?'<div class="circle-collab-response"><strong>Creator response</strong><p>'+esc(item.creator_response)+'</p></div>':"")+'</article>';
  }).join("");
  box.innerHTML='<div class="circle-resource-filter"><label>Show <select id="circleCollabFilter"><option value="all">All collaboration</option><option value="idea">Project ideas</option><option value="resource">Shared resources</option><option value="poll">Polls</option></select></label></div>'+(me?'<form id="circleCollabForm" class="group-form circle-collab-form"><label class="social-field">Share with the group<select name="content_type"><option value="idea">Project idea</option><option value="resource">Useful resource link</option><option value="poll">Quick poll</option></select></label><label class="social-field">Title<input name="title" maxlength="160" minlength="3" required placeholder="What should the group work on?"></label><label class="social-field" id="circleCollabBodyLabel">Details<textarea name="body" maxlength="3000" required placeholder="Describe the idea or paste a resource URL…"></textarea></label><div id="circlePollBuilder" hidden><label class="social-field">Poll choices (one per line, 2–6 choices)<textarea name="poll_options" maxlength="500" placeholder="Option one&#10;Option two"></textarea></label></div><button class="button button-red" type="submit">Share</button><p id="circleCollabMessage" class="social-message"></p></form>':"")+(cards||'<div class="social-empty">No ideas or polls yet. Start the first collaboration.</div>');
  $("#circleCollabFilter")?.addEventListener("change",ev=>{const value=ev.currentTarget.value;box.querySelectorAll(".circle-collab-card").forEach(card=>{card.hidden=value!=="all"&&card.dataset.kind!==value})});
  const form=$("#circleCollabForm");
  if(form){
   const type=form.elements.content_type,bodyLabel=$("#circleCollabBodyLabel"),pollBuilder=$("#circlePollBuilder"),body=form.elements.body;
   type.addEventListener("change",()=>{const poll=type.value==="poll",resource=type.value==="resource";pollBuilder.hidden=!poll;bodyLabel.querySelector("label");body.placeholder=resource?"Paste a full https:// resource link…":poll?"Add context for this poll…":"Describe the idea and how members can contribute…";body.required=true;});
   form.addEventListener("submit",async ev=>{
    ev.preventDefault();const data=new FormData(form),contentType=String(data.get("content_type")),title=String(data.get("title")||"").trim(),bodyText=String(data.get("body")||"").trim();
    if(contentType==="resource"&&!safeHttpUrl(bodyText)){say($("#circleCollabMessage"),"Resource links must start with http:// or https://.","error");return}
    let options=[];
    if(contentType==="poll"){options=String(data.get("poll_options")||"").split("\n").map(x=>x.trim()).filter(Boolean);if(options.length<2||options.length>6||new Set(options).size!==options.length){say($("#circleCollabMessage"),"Add 2–6 unique poll choices, one per line.","error");return}}
    if(!title||!bodyText){say($("#circleCollabMessage"),"Add a title and some details.","error");return}
    const btn=form.querySelector("button");btn.disabled=true;
    const {error}=await db.from("podcast_community_circle_collaborations").insert({circle_id:circleId,author_id:me.id,content_type:contentType,title,body:bodyText,poll_options:options,status:"submitted",creator_response:""});
    btn.disabled=false;if(error){say($("#circleCollabMessage"),error.message,"error");return}form.reset();pollBuilder.hidden=true;body.placeholder="Describe the idea or paste a resource URL…";say($("#circleCollabMessage"),"Shared with your group.","success");await loadCollaborations(circleId,true);
   });
  }
  box.querySelectorAll("[data-poll]").forEach(btn=>btn.addEventListener("click",async()=>{if(btn.disabled)return;const choice=btn.dataset.choice;btn.disabled=true;const {error}=await db.from("podcast_community_circle_collaboration_votes").insert({collaboration_id:btn.dataset.poll,circle_id:circleId,voter_id:me.id,choice});if(error){say($("#circleCollabMessage"),error.message||"Your vote could not be saved.","error");btn.disabled=false;return}await loadCollaborations(circleId,true)}));
 }
 async function loadPosts(circleId,isMember,canHost=false){
  const box=$("#circlePosts");if(!box)return;
  const {data:posts,error}=await db.from("podcast_community_circle_posts").select("id,author_id,body,created_at,post_type,is_locked,is_pinned,deleted_at,event_id").eq("circle_id",circleId).is("deleted_at",null).order("is_pinned",{ascending:false}).order("created_at",{ascending:false}).limit(40);
  if(error){box.innerHTML='<div class="social-empty">Discussions could not load: '+esc(error.message)+'</div>';return}
  if(!posts?.length){box.innerHTML='<div class="social-empty">No discussions yet. Start the first conversation.</div>';return}
  const ids=[...new Set(posts.map(p=>p.author_id))],{data:ps}=await db.from("community_profiles").select("id,display_name,username,avatar_url").in("id",ids);const map=new Map((ps||[]).map(p=>[p.id,p]));
  const eventIds=[...new Set(posts.map(p=>p.event_id).filter(Boolean))],{data:eventRows}=eventIds.length?await db.from("podcast_community_circle_events").select("id,title,starts_at").in("id",eventIds):{data:[]};const eventMap=new Map((eventRows||[]).map(e=>[e.id,e]));
  const [{data:replies},{data:reactionRows}]=await Promise.all([
   db.from("podcast_community_circle_replies").select("id,post_id,author_id,body,created_at,is_helpful").eq("circle_id",circleId).in("post_id",posts.map(p=>p.id)).order("created_at",{ascending:true}).limit(200),
   isMember?db.from("podcast_community_circle_post_reactions").select("post_id,user_id,reaction").eq("circle_id",circleId).in("post_id",posts.map(p=>p.id)):Promise.resolve({data:[]})
  ]);
  const replyIds=[...new Set((replies||[]).map(p=>p.author_id))],{data:rps}=replyIds.length?await db.from("community_profiles").select("id,display_name").in("id",replyIds):{data:[]};const rmap=new Map((rps||[]).map(p=>[p.id,p]));
  const counts=new Map();(reactionRows||[]).forEach(r=>{const k=r.post_id+"|"+r.reaction;counts.set(k,(counts.get(k)||0)+1)});
  const mine=new Map((reactionRows||[]).filter(r=>r.user_id===me?.id).map(r=>[r.post_id,r.reaction]));
  box.innerHTML=posts.map(p=>{const linked=eventMap.get(p.event_id),postReplies=(replies||[]).filter(r=>r.post_id===p.id);return '<article class="circle-post" id="circle-post-'+esc(p.id)+'"><div class="circle-post-meta"><strong>'+esc(map.get(p.author_id)?.display_name||"Community member")+'</strong><span class="social-muted">'+esc(date(p.created_at))+'</span>'+(p.post_type==="announcement"?'<span class="social-pill">Announcement</span>':"")+(p.is_pinned?'<span class="social-pill">Pinned</span>':"")+(linked?'<span class="social-pill">Event discussion · '+esc(linked.title)+'</span>':"")+'</div>'+(linked?'<p class="circle-post-event-link"><a class="text-link" href="#group-event-'+esc(linked.id)+'">View event · '+esc(date(linked.starts_at))+' ↗</a></p>':"")+'<p class="circle-post-body">'+esc(p.body)+'</p>'+(isMember?'<div class="circle-post-reactions">'+["like","insightful","celebrate"].map(kind=>'<button type="button" class="circle-reaction '+(mine.get(p.id)===kind?"is-selected":"")+'" data-post-reaction="'+esc(p.id)+'" data-reaction="'+kind+'" aria-pressed="'+(mine.get(p.id)===kind?'true':'false')+'">'+(kind==="like"?"♥ Like":kind==="insightful"?"✦ Insightful":"✧ Celebrate")+' <span>'+ (counts.get(p.id+"|"+kind)||0)+'</span></button>').join("")+'</div>':"")+(canHost?'<div class="social-actions circle-post-moderation"><button type="button" class="text-link" data-pin-circle-post="'+esc(p.id)+'" data-pinned="'+(p.is_pinned?"true":"false")+'">'+(p.is_pinned?"Unpin":"Pin")+'</button><button type="button" class="text-link" data-lock-circle-post="'+esc(p.id)+'" data-locked="'+(p.is_locked?"true":"false")+'">'+(p.is_locked?"Unlock replies":"Lock replies")+'</button></div>':"")+'<div class="circle-replies">'+postReplies.map(r=>'<div class="circle-reply '+(r.is_helpful?"is-helpful":"")+'"><div class="circle-reply-meta"><strong>'+esc(rmap.get(r.author_id)?.display_name||"Member")+'</strong><span class="social-muted"> · '+esc(date(r.created_at))+'</span>'+(r.is_helpful?'<span class="social-pill helpful-pill">Helpful answer</span>':"")+'</div><p>'+esc(r.body)+'</p>'+(canHost?'<button type="button" class="text-link" data-helpful-reply="'+esc(r.id)+'" data-helpful="'+(r.is_helpful?"true":"false")+'">'+(r.is_helpful?"Remove helpful mark":"Mark helpful")+'</button>':"")+'</div>').join("")+'</div>'+(isMember&&!p.is_locked?'<form class="circle-reply-form" data-post="'+esc(p.id)+'"><input name="body" maxlength="1500" required placeholder="Write a reply…"><button type="submit">Reply</button></form>':"")+'</article>'}).join("");
  box.querySelectorAll("[data-post-reaction]").forEach(btn=>btn.addEventListener("click",async()=>{if(btn.disabled)return;btn.disabled=true;const postId=btn.dataset.postReaction,kind=btn.dataset.reaction,current=mine.get(postId);let result;if(current===kind){result=await db.from("podcast_community_circle_post_reactions").delete().eq("post_id",postId).eq("user_id",me.id)}else{if(current)await db.from("podcast_community_circle_post_reactions").delete().eq("post_id",postId).eq("user_id",me.id);result=await db.from("podcast_community_circle_post_reactions").insert({circle_id:circleId,post_id:postId,user_id:me.id,reaction:kind})}if(result.error){btn.disabled=false;say($("#groupActionMessage"),result.error.message,"error");return}await loadPosts(circleId,isMember,canHost)}));
  box.querySelectorAll("[data-helpful-reply]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const helpful=btn.dataset.helpful!=="true";const {error:updateError}=await db.from("podcast_community_circle_replies").update({is_helpful:helpful,marked_helpful_by:helpful?me.id:null,marked_helpful_at:helpful?new Date().toISOString():null}).eq("id",btn.dataset.helpfulReply).eq("circle_id",circleId);if(updateError){btn.disabled=false;say($("#groupActionMessage"),updateError.message,"error");return}await loadPosts(circleId,isMember,canHost)}));
  box.querySelectorAll("[data-pin-circle-post],[data-lock-circle-post]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const pin=btn.hasAttribute("data-pin-circle-post"),field=pin?"is_pinned":"is_locked",value=btn.dataset[pin?"pinned":"locked"]!=="true";const {error:updateError}=await db.from("podcast_community_circle_posts").update({[field]:value,updated_at:new Date().toISOString()}).eq("id",pin?btn.dataset.pinCirclePost:btn.dataset.lockCirclePost).eq("circle_id",circleId);if(updateError){btn.disabled=false;say($("#groupActionMessage"),updateError.message,"error");return}await loadPosts(circleId,isMember,canHost)}));
  box.querySelectorAll(".circle-reply-form").forEach(form=>form.addEventListener("submit",async ev=>{ev.preventDefault();const body=String(new FormData(form).get("body")||"").trim();if(!body)return;const btn=form.querySelector("button");btn.disabled=true;const {error}=await db.from("podcast_community_circle_replies").insert({post_id:form.dataset.post,circle_id:circleId,author_id:me.id,body});btn.disabled=false;if(error){say($("#groupActionMessage"),error.message,"error");return}await loadPosts(circleId,isMember,canHost);await loadCircleActivity(circleId)}));
 }
 async function loadCircleActivity(circleId,canHost=false){
  const box=$("#circleActivity");if(!box)return;
  const since=new Date(Date.now()-30*86400000).toISOString();
  const {data:posts,error:pError}=await db.from("podcast_community_circle_posts").select("id,author_id,created_at").eq("circle_id",circleId).is("deleted_at",null).gte("created_at",since).limit(500);
  if(pError){box.innerHTML='<p class="social-muted">Group activity summary is temporarily unavailable.</p>';return}
  const postIds=(posts||[]).map(x=>x.id);
  const {data:replies,error:rError}=postIds.length?await db.from("podcast_community_circle_replies").select("author_id,created_at").eq("circle_id",circleId).in("post_id",postIds).gte("created_at",since).limit(1000):{data:[],error:null};
  if(rError){box.innerHTML='<p class="social-muted">Group activity summary is temporarily unavailable.</p>';return}
  const totals=new Map();[...(posts||[]),...(replies||[])].forEach(x=>totals.set(x.author_id,(totals.get(x.author_id)||0)+1));
  const top=[...totals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5),ids=top.map(x=>x[0]);
  const {data:profiles}=ids.length?await db.from("community_profiles").select("id,display_name").in("id",ids):{data:[]};
  const names=new Map((profiles||[]).map(x=>[x.id,x.display_name||"Member"]));
  let recap="";
  if(canHost){
   const monthStart=new Date();monthStart.setDate(1);monthStart.setHours(0,0,0,0);
   const prevStart=new Date(monthStart);prevStart.setMonth(prevStart.getMonth()-1);
   const nextStart=new Date(monthStart);nextStart.setMonth(nextStart.getMonth()+1);
   const results=await Promise.all([
    db.from("podcast_community_circle_members").select("member_id,joined_at").eq("circle_id",circleId).gte("joined_at",monthStart.toISOString()).lt("joined_at",nextStart.toISOString()).limit(1000),
    db.from("podcast_community_circle_posts").select("id,post_type").eq("circle_id",circleId).is("deleted_at",null).gte("created_at",monthStart.toISOString()).lt("created_at",nextStart.toISOString()).limit(1000),
    db.from("podcast_community_circle_replies").select("id").eq("circle_id",circleId).gte("created_at",monthStart.toISOString()).lt("created_at",nextStart.toISOString()).limit(2000),
    db.from("podcast_community_circle_posts").select("id").eq("circle_id",circleId).is("deleted_at",null).gte("created_at",prevStart.toISOString()).lt("created_at",monthStart.toISOString()).limit(1000),
    db.from("podcast_community_circle_replies").select("id").eq("circle_id",circleId).gte("created_at",prevStart.toISOString()).lt("created_at",monthStart.toISOString()).limit(2000),
    db.from("podcast_community_circle_events").select("id").eq("circle_id",circleId).gte("starts_at",monthStart.toISOString()).lt("starts_at",nextStart.toISOString()).limit(500)
   ]);
   const [membersNow,postsNow,repliesNow,postsPrev,repliesPrev,eventsNow]=results;
   const newMembers=(membersNow.data||[]).length,postCount=(postsNow.data||[]).length,replyCount=(repliesNow.data||[]).length;
   const total=postCount+replyCount,previous=(postsPrev.data||[]).length+(repliesPrev.data||[]).length,delta=total-previous;
   const announcements=(postsNow.data||[]).filter(p=>p.post_type==="announcement").length;
   const monthName=monthStart.toLocaleString(undefined,{month:"long",year:"numeric"});
   recap='<section class="group-monthly-recap"><span class="eyebrow">GROUP LEADERSHIP SNAPSHOT · '+esc(monthName.toUpperCase())+'</span><h4>Monthly group recap</h4><div class="group-growth-stats"><div><strong>'+newMembers+'</strong><span>new members</span></div><div><strong>'+postCount+'</strong><span>discussions</span></div><div><strong>'+replyCount+'</strong><span>replies</span></div><div><strong>'+(eventsNow.data||[]).length+'</strong><span>events</span></div></div><p class="social-muted">'+(delta>0?total+' contributions, up '+delta+' from last month.':delta<0?total+' contributions, down '+Math.abs(delta)+' from last month.':total+' contributions, matching last month.')+' '+announcements+' announcements posted this month.</p></section>';
  }
  box.innerHTML='<p class="social-muted">Contributions in the last 30 days</p><div class="circle-activity-total"><strong>'+((posts||[]).length+(replies||[]).length)+'</strong><span>group contributions</span></div>'+(top.length?'<ol class="circle-activity-list">'+top.map(([id,count])=>'<li><span>'+esc(names.get(id)||"Member")+'</span><strong>'+count+'</strong></li>').join("")+'</ol>':'<p class="social-muted">The first group contributions will appear here.</p>')+recap;
 }
 async function loadEvents(){
  const box=$("#eventCards");const {data,error}=await db.from("podcast_community_circle_events").select("id,circle_id,title,description,event_type,starts_at,ends_at,location_type,location_text,meeting_url,episode_url,status,branch_key").eq("status","scheduled").in("branch_key",["community","podcasting"]).gte("starts_at",new Date().toISOString()).order("starts_at",{ascending:true}).limit(12);
  if(error){box.innerHTML='<div class="social-empty">Events could not load: '+esc(error.message)+'</div>';return}
  const ids=[...new Set((data||[]).map(e=>e.circle_id))],names=new Map(circles.map(c=>[c.id,c.name]));
  box.innerHTML=(data||[]).map(e=>'<article class="event-card"><div class="event-date">'+esc(date(e.starts_at))+'</div><h3>'+esc(e.title)+'</h3><p>'+esc(e.description||"")+'</p><p class="social-muted">'+esc(names.get(e.circle_id)||"CrowRules group")+' · '+esc(e.event_type.replaceAll("_"," "))+' · '+esc(e.location_type.replaceAll("_"," "))+(e.location_text?' · '+esc(e.location_text):"")+'</p><a href="groups.html?circle='+encodeURIComponent(e.circle_id)+'" class="text-link">Open group & RSVP ↗</a></article>').join("")||'<div class="social-empty">No upcoming events have been scheduled yet.</div>';
 }
 async function loadCircleEvents(circleId,isMember,canHost){
  const box=$("#circleEvents");const {data,error}=await db.from("podcast_community_circle_events").select("id,title,description,event_type,starts_at,ends_at,location_type,location_text,meeting_url,episode_url,status").eq("circle_id",circleId).order("starts_at",{ascending:true}).limit(30);
  if(error){box.innerHTML='<div class="social-empty">Group events could not load: '+esc(error.message)+'</div>';return}
  const events=data||[];if(!events.length){box.innerHTML='<div class="social-empty">No events scheduled for this group.</div>';return}
  let rsvps=[],threads=[];if(isMember){const [r,t]=await Promise.all([db.from("podcast_community_circle_event_rsvps").select("event_id,response").eq("user_id",me.id).in("event_id",events.map(e=>e.id)),db.from("podcast_community_circle_posts").select("id,event_id").eq("circle_id",circleId).in("event_id",events.map(e=>e.id)).is("deleted_at",null)]);rsvps=r.data||[];threads=t.data||[]}
  const threadMap=new Map((threads||[]).map(t=>[t.event_id,t.id]));
  box.innerHTML=events.map(e=>{const response=rsvps.find(r=>r.event_id===e.id)?.response,thread=threadMap.get(e.id);return '<article class="event-card" id="group-event-'+esc(e.id)+'"><span class="social-pill">'+esc(e.status)+'</span><h4>'+esc(e.title)+'</h4><p class="social-muted">'+esc(date(e.starts_at))+' · '+esc(e.event_type.replaceAll("_"," "))+'</p><p>'+esc(e.description||"")+'</p><p class="social-muted">'+esc(e.location_type.replaceAll("_"," "))+(e.location_text?' · '+esc(e.location_text):"")+'</p>'+(safeHttpUrl(e.meeting_url)?'<a class="text-link" href="'+esc(safeHttpUrl(e.meeting_url))+'" target="_blank" rel="noopener noreferrer">Open meeting link ↗</a>':"")+(isMember?'<div class="social-actions"><button class="button button-outline button-small" data-rsvp="'+esc(e.id)+'" data-response="'+(response==="going"?"interested":"going")+'">'+(response==="going"?"Going · Change RSVP":"RSVP going")+'</button><button class="button button-outline button-small" data-rsvp="'+esc(e.id)+'" data-response="interested">Interested</button>'+(response?'<button class="text-link" data-cancel-rsvp="'+esc(e.id)+'">Cancel RSVP</button>':"")+(thread?'<a class="text-link" href="#circle-post-'+esc(thread)+'">Open event discussion ↗</a>':'<button class="text-link" data-start-event-discussion="'+esc(e.id)+'">Start event discussion</button>')+'</div>':"")+'</article>'}).join("");
  box.querySelectorAll("[data-start-event-discussion]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const event=events.find(e=>e.id===btn.dataset.startEventDiscussion);if(!event)return;const body="Event discussion: "+event.title+"\n\nUse this thread to ask questions, share plans, and keep the conversation going before and after the event.";const {error:postError}=await db.from("podcast_community_circle_posts").insert({circle_id:circleId,author_id:me.id,body,post_type:"event_discussion",event_id:event.id});if(postError){btn.disabled=false;say($("#groupActionMessage"),postError.message,"error");return}await loadPosts(circleId,isMember,canHost);await loadCircleEvents(circleId,isMember,canHost);document.querySelector("#circlePosts")?.scrollIntoView({behavior:"smooth"});}));
  box.querySelectorAll("[data-rsvp]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const {error}=await db.from("podcast_community_circle_event_rsvps").upsert({event_id:btn.dataset.rsvp,user_id:me.id,response:btn.dataset.response,updated_at:new Date().toISOString()},{onConflict:"event_id,user_id"});if(error){say($("#groupActionMessage"),error.message,"error");btn.disabled=false;return}await loadCircleEvents(circleId,isMember,canHost)}));
  box.querySelectorAll("[data-cancel-rsvp]").forEach(btn=>btn.addEventListener("click",async()=>{const {error}=await db.from("podcast_community_circle_event_rsvps").delete().eq("event_id",btn.dataset.cancelRsvp).eq("user_id",me.id);if(error){say($("#groupActionMessage"),error.message,"error");return}await loadCircleEvents(circleId,isMember,canHost)}));
 }
 function renderEventForm(circleId){
  $("#circleEventComposer").innerHTML='<details class="event-create"><summary>Schedule a group event</summary><form id="circleEventForm" class="group-form"><label class="social-field">Event title<input name="title" minlength="3" maxlength="120" required></label><label class="social-field">Description<textarea name="description" maxlength="3000"></textarea></label><label class="social-field">Event type<select name="event_type"><option value="listening_party">Listening party</option><option value="meetup">Meetup</option><option value="ama">Creator Q&A / AMA</option><option value="livestream">Livestream</option><option value="other">Other</option></select></label><label class="social-field">Start date and time<input type="datetime-local" name="starts_at" required></label><label class="social-field">End date and time<input type="datetime-local" name="ends_at"></label><label class="social-field">Format<select name="location_type"><option value="online">Online</option><option value="in_person">In person</option><option value="hybrid">Hybrid</option></select></label><label class="social-field">Location or details<input name="location_text" maxlength="300" placeholder="Online, Tacoma, WA…"></label><label class="social-field">Meeting URL (optional)<input name="meeting_url" type="url" maxlength="1000" placeholder="https://…"></label><button class="button button-red" type="submit">Schedule event</button><p id="circleEventMessage" class="social-message"></p></form></details>';
  $("#circleEventForm").addEventListener("submit",async ev=>{ev.preventDefault();const data=new FormData(ev.currentTarget),starts=new Date(data.get("starts_at")),ends=data.get("ends_at")?new Date(data.get("ends_at")):null;if(isNaN(starts)||starts<=new Date()||(ends&&ends<=starts)){say($("#circleEventMessage"),"Choose a future start time and an end time after the start.","error");return}const btn=ev.currentTarget.querySelector("button");btn.disabled=true;const meeting=String(data.get("meeting_url")||"").trim();if(meeting&&!safeHttpUrl(meeting)){say($("#circleEventMessage"),"Meeting links must use http:// or https://.","error");btn.disabled=false;return}const payload={circle_id:circleId,creator_id:me.id,title:String(data.get("title")||"").trim(),description:String(data.get("description")||"").trim(),event_type:data.get("event_type"),starts_at:starts.toISOString(),ends_at:ends?.toISOString()||null,location_type:data.get("location_type"),location_text:String(data.get("location_text")||"").trim(),meeting_url:meeting,episode_url:"",status:"scheduled",branch_key:"podcasting"};const {error}=await db.from("podcast_community_circle_events").insert(payload);btn.disabled=false;if(error){say($("#circleEventMessage"),error.message,"error");return}say($("#circleEventMessage"),"Your group event is scheduled.","success");await loadCircleEvents(circleId,true,true);await loadEvents()});
 }
 init();
})();