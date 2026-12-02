// Phase 5.19: member-private community activity dashboard.
(() => {
 const db=window.crSupabase,$=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fallback="https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=400&q=80";
 const say=(el,t,k="")=>{if(el){el.className="social-message "+(k?"social-"+k:"");el.textContent=t}};
 const time=t=>{const d=new Date(t);return isNaN(d)? "":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 async function currentUser(){if(!db)return null;const {data}=await db.auth.getUser();return data.user||null}
 async function reportContent(type,id){const me=await currentUser();if(!me){location.href="login.html";return}const reason=prompt("Why are you reporting this "+type+"? (spam, harassment, inappropriate content, misinformation, or other)");if(!reason||!reason.trim())return;const details=prompt("Additional details (optional):")||"";const {error}=await db.from("community_reports").insert({reporter_id:me.id,target_type:type,target_id:id,reason:reason.trim().slice(0,120),details:details.trim().slice(0,1000)});if(error){alert("Your report could not be submitted: "+error.message);return}alert("Thank you. Your report has been sent to the CrowRules moderation team.")}
 async function ensureProfile(me){let {data}=await db.from("community_profiles").select("id,display_name,username,avatar_url,bio,is_public,member_type,role").eq("id",me.id).maybeSingle();if(!data){const {error}=await db.from("community_profiles").insert({id:me.id,display_name:me.user_metadata?.display_name||"Community Member",is_public:false});if(!error){const r=await db.from("community_profiles").select("id,display_name,username,avatar_url,bio,is_public,member_type,role").eq("id",me.id).maybeSingle();data=r.data}}return data}
 async function renderCommunityActivityDashboard(me){
  const host=$("#communityActivityDashboard");if(!host)return;
  if(!me){host.innerHTML='<div class="community-activity-guest"><span class="eyebrow">YOUR COMMUNITY</span><h2>Your activity, in one place</h2><p class="social-muted">Sign in to see your posts, conversations, connections, and saved discussions.</p><a class="button button-outline" href="login.html">Log in to view activity</a></div>';return}
  host.innerHTML='<div class="community-activity-loading">Loading your community insights…</div>';
  const [posts,comments,reactions,following,followers,saves,collections,recent]=await Promise.all([
   db.from("cr_podcast_activity_v5").select("id",{count:"exact",head:true}).eq("user_id",me.id).eq("activity_type","community_post").eq("is_public",true),
   db.from("cr_podcast_activity_v5").select("id",{count:"exact",head:true}).eq("user_id",me.id).eq("activity_type","community_comment").eq("is_public",true),
   db.from("cr_podcast_activity_v5").select("id",{count:"exact",head:true}).eq("user_id",me.id).eq("activity_type","community_reaction").eq("is_public",true),
   db.from("community_follows").select("followed_id",{count:"exact",head:true}).eq("follower_id",me.id),
   db.from("community_follows").select("follower_id",{count:"exact",head:true}).eq("followed_id",me.id),
   db.from("community_saves").select("id",{count:"exact",head:true}).eq("user_id",me.id).eq("item_type","posts"),
   db.from("community_collections").select("id",{count:"exact",head:true}).eq("user_id",me.id),
   db.from("cr_podcast_activity_v5").select("created_at,activity_type").eq("user_id",me.id).eq("is_public",true).in("activity_type",["community_post","community_comment","community_reaction"]).order("created_at",{ascending:false}).limit(1)
  ]);
  const results=[posts,comments,reactions,following,followers,saves,collections,recent];
  if(results.some(x=>x.error)){host.innerHTML='<div class="social-empty">Your activity summary could not be loaded. Your community posts and saved discussions are still available below.</div>';return}
  const n=x=>Number(x.count||0),p=n(posts),c=n(comments),r=n(reactions),f=n(following),fr=n(followers),s=n(saves),co=n(collections),last=recent.data?.[0];
  const total=p+c+r,when=last?time(last.created_at):"No community activity yet";
  host.innerHTML='<div class="community-activity-head"><div><span class="eyebrow">YOUR COMMUNITY AT A GLANCE</span><h2>My activity dashboard</h2><p class="social-muted">Private to you · Personal contribution and library statistics.</p></div><button type="button" class="community-feed-refresh" id="communityActivityRefresh">Refresh</button></div><div class="community-activity-stats"><div class="community-activity-stat"><strong>'+p.toLocaleString()+'</strong><span>Posts</span></div><div class="community-activity-stat"><strong>'+c.toLocaleString()+'</strong><span>Comments</span></div><div class="community-activity-stat"><strong>'+r.toLocaleString()+'</strong><span>Reactions</span></div><div class="community-activity-stat"><strong>'+f.toLocaleString()+'</strong><span>Following</span></div><div class="community-activity-stat"><strong>'+fr.toLocaleString()+'</strong><span>Followers</span></div><div class="community-activity-stat"><strong>'+s.toLocaleString()+'</strong><span>Saved posts</span></div><div class="community-activity-stat"><strong>'+co.toLocaleString()+'</strong><span>Collections</span></div><div class="community-activity-stat"><strong>'+total.toLocaleString()+'</strong><span>Total contributions</span></div></div><div class="community-insights"><div class="community-insights-head"><div><span class="eyebrow">YOUR MOMENTUM</span><h3>Engagement trends</h3><p class="social-muted">Your public posts, comments, and reactions over time.</p></div><div class="community-insights-ranges" role="group" aria-label="Trend date range"><button type="button" data-insight-range="7" aria-pressed="true">7 days</button><button type="button" data-insight-range="30" aria-pressed="false">30 days</button><button type="button" data-insight-range="90" aria-pressed="false">90 days</button></div></div><div id="communityInsightsChart" class="community-insights-chart"><p class="community-activity-loading">Loading contribution history…</p></div><div id="communityInsightsSummary" class="community-insights-summary"></div></div><div class="community-activity-footer"><span>Most recent contribution: '+esc(when)+'</span><div class="community-activity-links"><button type="button" data-activity-mode="all">View community feed</button><button type="button" data-activity-mode="saved">View saved posts</button><a href="member.html">View my profile</a></div></div>';
  $("#communityActivityRefresh")?.addEventListener("click",()=>renderCommunityActivityDashboard(me));
  host.querySelectorAll("[data-activity-mode]").forEach(b=>b.addEventListener("click",()=>{const mode=$("#communityFeedMode");if(mode){mode.value=b.dataset.activityMode;mode.dispatchEvent(new Event("change"));$("#communityFeed")?.scrollIntoView({behavior:"smooth",block:"start"})}}));
  const chart=$("#communityInsightsChart"),summary=$("#communityInsightsSummary");
  const now=new Date(),since=new Date(now);since.setDate(since.getDate()-89);since.setHours(0,0,0,0);
  let history=[],offset=0,hasMore=true;
  while(hasMore&&offset<50000){
   const page=await db.from("cr_podcast_activity_v5").select("created_at,activity_type").eq("user_id",me.id).eq("is_public",true).in("activity_type",["community_post","community_comment","community_reaction"]).gte("created_at",since.toISOString()).order("created_at",{ascending:true}).range(offset,offset+999);
   if(page.error){chart.innerHTML='<p class="social-muted">Contribution history is temporarily unavailable.</p>';return}
   history.push(...(page.data||[]));hasMore=(page.data||[]).length===1000;offset+=1000;
  }
  function renderTrend(days){
   const startDate=new Date(now);startDate.setDate(startDate.getDate()-(days-1));startDate.setHours(0,0,0,0);
   const visible=history.filter(x=>new Date(x.created_at)>=startDate);
   const weekly=days===90,slots=weekly?13:days,counts=Array.from({length:slots},()=>({total:0,community_post:0,community_comment:0,community_reaction:0}));
   visible.forEach(x=>{const d=new Date(x.created_at);const day=Math.floor((d-startDate)/86400000);const slot=weekly?Math.min(12,Math.floor(day/7)):day;if(slot>=0&&slot<slots){counts[slot].total++;if(counts[slot][x.activity_type]!==undefined)counts[slot][x.activity_type]++}});
   const max=Math.max(1,...counts.map(x=>x.total)),sum=visible.length;
   chart.innerHTML='<div class="community-insights-total"><strong>'+sum.toLocaleString()+'</strong><span>contributions in the past '+days+' days</span></div><div class="community-insights-bars" role="img" aria-label="'+sum+' contributions across the past '+days+' days">'+counts.map((x,i)=>{const height=x.total?Math.max(5,Math.round(x.total/max*100)):2;const label=weekly?'Week '+(i+1):new Date(startDate.getTime()+i*86400000).toLocaleDateString(undefined,{month:"short",day:"numeric"});return '<div class="community-insights-bar-wrap" title="'+esc(label+': '+x.total+' contributions')+'"><div class="community-insights-bar" style="height:'+height+'%"></div><span>'+((days===7||i%5===0||i===slots-1)?esc(weekly?'W'+(i+1):new Date(startDate.getTime()+i*86400000).toLocaleDateString(undefined,{month:"numeric",day:"numeric"})):'')+'</span></div>'}).join('')+'</div>';
   const types=[["Posts","community_post"],["Comments","community_comment"],["Reactions","community_reaction"]];
   summary.innerHTML=types.map(([label,key])=>'<span><strong>'+counts.reduce((a,x)=>a+x[key],0).toLocaleString()+'</strong> '+label+'</span>').join('')+(sum===0?'<p class="social-muted">No public community contributions in this period yet. Your next conversation starts with one post.</p>':'');
   host.querySelectorAll("[data-insight-range]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.insightRange)===days)));
  }
  host.querySelectorAll("[data-insight-range]").forEach(b=>b.addEventListener("click",()=>renderTrend(Number(b.dataset.insightRange))));
  renderTrend(7);
 }
 async function renderCommunityEvents(me){
  const host=$("#communityEventsPanel");if(!host)return;
  let eventView="list";
  const eventTypeLabels={live_show:"Live show",listening_party:"Listening party",q_and_a:"Q&A",workshop:"Workshop",meetup:"Meetup",awards:"Awards",community:"Community gathering"};
  const dateLabel=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?"Date to be confirmed":d.toLocaleString(undefined,{weekday:"short",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"})};
  host.innerHTML='<div class="community-events-head"><div><span class="eyebrow">MEET THE COMMUNITY</span><h2>Community events</h2><p class="social-muted">Create a listening party, meetup, live discussion, or community gathering.</p></div><div class="community-events-controls"><label><span>Event history</span><select id="communityEventPeriod"><option value="upcoming">Upcoming</option><option value="past">Past events</option></select></label><button type="button" class="community-feed-refresh" id="communityEventsRefresh">Refresh</button></div></div><div id="communityEventComposer"></div><div class="community-event-discovery"><label><span>Search events</span><input id="communityEventSearch" type="search" placeholder="Search title, details, or location"></label><label><span>Event type</span><select id="communityEventTypeFilter"><option value="all">All event types</option><option value="community">Community gathering</option><option value="live_show">Live show</option><option value="listening_party">Listening party</option><option value="q_and_a">Q&amp;A</option><option value="workshop">Workshop</option><option value="meetup">Meetup</option><option value="awards">Awards</option></select></label><label><span>Month</span><input id="communityEventMonth" type="month"></label><label><span>Group calendar</span><select id="communityEventCircleFilter"><option value="all">All events</option>'+circleFilterOptions+'</select></label><button type="button" id="communityEventViewToggle" class="community-feed-refresh" aria-pressed="false">Calendar view</button><button type="button" id="communityEventClearFilters" class="community-feed-refresh">Clear filters</button></div><div id="communityEventCalendar" class="community-event-calendar" hidden></div><div id="communityEventResultCount" class="social-muted" aria-live="polite"></div><div id="communityEventsList" class="community-events-list"><p class="social-muted">Loading upcoming events…</p></div>';
  const composer=$("#communityEventComposer");
  let circleNames=new Map(),circleFilterOptions="";
  if(me){
   const myCircleMemberships=await db.from("podcast_community_circle_members").select("circle_id").eq("member_id",me.id);
   const myCircleIds=(myCircleMemberships.data||[]).map(x=>x.circle_id);
   const myCircles=myCircleIds.length?await db.from("podcast_community_circles").select("id,name").in("id",myCircleIds):{data:[]};
   circleNames=new Map((myCircles.data||[]).map(c=>[c.id,c.name]));
   const groupOptions=(myCircles.data||[]).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("");
   circleFilterOptions=groupOptions;
   composer.innerHTML='<form id="communityEventForm" class="community-event-form"><div class="community-event-form-grid"><label><span>Event title</span><input name="title" minlength="5" maxlength="140" required placeholder="What are we getting together for?"></label><label><span>Event type</span><select name="event_type"><option value="community">Community gathering</option><option value="listening_party">Listening party</option><option value="live_show">Live show</option><option value="q_and_a">Q&amp;A</option><option value="workshop">Workshop</option><option value="awards">Awards</option></select></label><label><span>Starts</span><input type="datetime-local" name="starts_at" required></label><label><span>Ends (optional)</span><input type="datetime-local" name="ends_at"></label><label><span>RSVP capacity (optional)</span><input type="number" name="capacity" min="1" max="10000" step="1" placeholder="Unlimited"></label><label><span>Host in group (optional)</span><select name="circle_id"><option value="">Public community event</option>'+groupOptions+'</select></label><label><span>Repeat event</span><select name="recurrence_rule"><option value="none">One-time event</option><option value="weekly">Weekly · 6 dates</option><option value="monthly">Monthly · 6 dates</option></select></label><label><span>Location (optional)</span><input name="location" maxlength="180" placeholder="Online, venue, or city"></label><label><span>Event link (optional)</span><input name="event_url" type="url" placeholder="https://…"></label></div><label><span>Event details</span><textarea name="description" minlength="10" maxlength="3000" required placeholder="Tell members what to expect…"></textarea></label><div class="community-event-form-footer"><span class="social-muted" id="communityEventVisibilityHint">Public event · Anyone can view and RSVP</span><button type="submit" class="button button-red">Publish event</button></div><p class="social-message" id="communityEventMessage" aria-live="polite"></p></form>';
   $("#communityEventForm").elements.circle_id.addEventListener("change",ev=>{$("#communityEventVisibilityHint").textContent=ev.target.value?"Group event · Only group members can view and RSVP":"Public event · Anyone can view and RSVP"});
   $("#communityEventForm").addEventListener("submit",async ev=>{
    ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),start=String(fd.get("starts_at")||""),end=String(fd.get("ends_at")||""),title=String(fd.get("title")||"").trim(),description=String(fd.get("description")||"").trim(),eventUrl=String(fd.get("event_url")||"").trim();
    const startsAt=new Date(start),endsAt=end?new Date(end):null;
    if(title.length<5||description.length<10||Number.isNaN(startsAt.getTime())||startsAt<=new Date()||(endsAt&&(!(endsAt>startsAt)||Number.isNaN(endsAt.getTime())))){say($("#communityEventMessage"),"Check the title, description, and future start/end times.","error");return}
    if(eventUrl&&!/^https:\/\//i.test(eventUrl)){say($("#communityEventMessage"),"Event links must begin with https://.","error");return}
    const capacityRaw=String(fd.get("capacity")||"").trim(),capacity=capacityRaw?Number(capacityRaw):null,recurrence=String(fd.get("recurrence_rule")||"none"),circleId=String(fd.get("circle_id")||"").trim()||null;
    if(capacity!==null&&(!Number.isInteger(capacity)||capacity<1||capacity>10000)){say($("#communityEventMessage"),"Capacity must be a whole number from 1 to 10,000.","error");return}
    const btn=form.querySelector('[type="submit"]');btn.disabled=true;
    const seriesId=recurrence==="none"?null:crypto.randomUUID(),occurrences=[];
    for(let index=0;index<(recurrence==="none"?1:6);index++){
     const startDate=new Date(startsAt),endDate=endsAt?new Date(endsAt):null;
     if(recurrence==="weekly"){startDate.setDate(startDate.getDate()+index*7);if(endDate)endDate.setDate(endDate.getDate()+index*7)}
     if(recurrence==="monthly"&&index>0){const day=startDate.getDate();startDate.setDate(1);startDate.setMonth(startDate.getMonth()+index);const lastDay=new Date(startDate.getFullYear(),startDate.getMonth()+1,0).getDate();startDate.setDate(Math.min(day,lastDay));if(endDate){const endDay=endDate.getDate();endDate.setDate(1);endDate.setMonth(endDate.getMonth()+index);endDate.setDate(Math.min(endDay,new Date(endDate.getFullYear(),endDate.getMonth()+1,0).getDate()))}}
     occurrences.push({host_id:me.id,title,description,event_type:String(fd.get("event_type")||"community"),starts_at:startDate.toISOString(),ends_at:endDate?endDate.toISOString():null,location:String(fd.get("location")||"").trim()||null,event_url:eventUrl||null,capacity,recurrence_group_id:seriesId,recurrence_rule:recurrence,circle_id:circleId,visibility:circleId?"members":"public",status:"published",is_published:true});
    }
    const result=await db.from("community_events").insert(occurrences);
    btn.disabled=false;if(result.error){say($("#communityEventMessage"),"The event could not be published: "+result.error.message,"error");return}
    form.reset();say($("#communityEventMessage"),recurrence==="none"?"Your event is published. Members can now RSVP.":"Your 6-date event series is published.","success");await renderCommunityEvents(me);
   });
  }else composer.innerHTML='<div class="community-signin"><p>Sign in to create an event or RSVP to a community gathering.</p><a class="button button-red" href="login.html">Log in</a> <a class="text-link" href="signup.html">Join free</a></div>';
  async function load(){
   const list=$("#communityEventsList");if(!list)return;
   const past=$("#communityEventPeriod")?.value==="past";
   let eventQuery=db.from("community_events").select("id,host_id,title,description,event_type,starts_at,ends_at,location,event_url,capacity,recurrence_group_id,recurrence_rule,circle_id,created_at").eq("status","published").eq("is_published",true).or("and(visibility.eq.public,circle_id.is.null),and(visibility.eq.members,circle_id.not.is.null)");
   eventQuery=past?eventQuery.lt("starts_at",new Date().toISOString()):eventQuery.gte("starts_at",new Date().toISOString());
   const eventsResult=await eventQuery.order("starts_at",{ascending:past}).limit(50);
   if(eventsResult.error){list.innerHTML='<p class="social-empty">Upcoming events could not be loaded right now.</p>';return}
   const events=eventsResult.data||[];if(!events.length){list.innerHTML='<div class="social-empty">'+(past?"No past community events yet.":"No upcoming community events yet. Be the first to organize one!")+'</div>';return}
   const searchText=($("#communityEventSearch")?.value||"").trim().toLowerCase(),typeFilter=$("#communityEventTypeFilter")?.value||"all",monthFilter=$("#communityEventMonth")?.value||"";
   const filteredEvents=events.filter(e=>(typeFilter==="all"||e.event_type===typeFilter)&&(!monthFilter||e.starts_at.slice(0,7)===monthFilter)&&($("#communityEventCircleFilter")?.value==="all"||!$("#communityEventCircleFilter")?.value||e.circle_id===$("#communityEventCircleFilter").value)&&(!searchText||[e.title,e.description,e.location,e.event_type].some(v=>String(v||"").toLowerCase().includes(searchText))));
   $("#communityEventResultCount").textContent=filteredEvents.length+" of "+events.length+" events shown";
   if(!filteredEvents.length){list.innerHTML='<div class="social-empty">No events match these filters. Try another search, category, or month.</div>';$("#communityEventCalendar").innerHTML="";$("#communityEventCalendar").hidden=true;list.hidden=false;return}
   const ids=filteredEvents.map(e=>e.id),[rsvps,comments]=await Promise.all([
    me?db.from("community_event_rsvps").select("event_id,user_id,response,show_attendance,reminders_enabled").in("event_id",ids):Promise.resolve({data:[]}),
    db.from("community_event_comments").select("id,event_id,user_id,body,edited_at,created_at").in("event_id",ids).order("created_at",{ascending:true}).limit(300)
   ]);
   const commentsData=comments.data||[],publicRsvpRows=(rsvps.data||[]).filter(x=>x.show_attendance===true),userIds=[...new Set([...commentsData.map(x=>x.user_id),...publicRsvpRows.map(x=>x.user_id)])];
   const profiles=userIds.length?await db.from("community_profiles").select("id,display_name,username").in("id",userIds):{data:[]};
   const names=new Map((profiles.data||[]).map(p=>[p.id,p.display_name||p.username||"Community member"]));
   const rsvpRows=rsvps.data||[];
   $("#communityEventResultCount").textContent=filteredEvents.length+" of "+events.length+" events shown";
   const calendar=$("#communityEventCalendar");
   if(eventView==="calendar"){
    const selectedMonth=monthFilter||new Date(filteredEvents[0].starts_at).toISOString().slice(0,7),[year,month]=selectedMonth.split("-").map(Number),firstDay=new Date(year,month-1,1),offset=firstDay.getDay(),daysInMonth=new Date(year,month,0).getDate(),byDay=new Map();
    filteredEvents.forEach(e=>{const key=new Date(e.starts_at).toLocaleDateString("en-CA");if(!byDay.has(key))byDay.set(key,[]);byDay.get(key).push(e)});
    const cells=Array.from({length:offset},()=>'<div class="community-calendar-day is-empty"></div>');
    for(let day=1;day<=daysInMonth;day++){const date=new Date(year,month-1,day),key=[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-"),items=byDay.get(key)||[];cells.push('<div class="community-calendar-day"><strong>'+day+'</strong>'+items.map(e=>'<a href="#event-'+esc(e.id)+'" title="'+esc(e.title)+'">'+esc(e.title)+'</a>').join("")+'</div>')}
    calendar.innerHTML='<div class="community-calendar-heading"><strong>'+esc(firstDay.toLocaleDateString(undefined,{month:"long",year:"numeric"}))+'</strong><span>Choose an event to jump to its details</span></div><div class="community-calendar-grid">'+["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>'<div class="community-calendar-weekday">'+d+'</div>').join("")+cells.join("")+'</div>';
    calendar.hidden=false;list.hidden=false;
   }else{calendar.hidden=true;list.hidden=false}
   list.innerHTML=filteredEvents.map(e=>{
    const mine=rsvpRows.find(r=>r.user_id===me?.id&&r.event_id===e.id),publicGoing=rsvpRows.filter(r=>r.event_id===e.id&&r.response==="going"&&r.show_attendance),publicInterested=rsvpRows.filter(r=>r.event_id===e.id&&r.response==="interested"&&r.show_attendance),going=publicGoing.length,interested=publicInterested.length;
    const attendeeNames=[...publicGoing.map(r=>({id:r.user_id,response:"Going"})),...publicInterested.map(r=>({id:r.user_id,response:"Interested"}))].map(r=>({name:names.get(r.id)||"Community member",response:r.response}));
    const eventComments=commentsData.filter(x=>x.event_id===e.id);
    const hostControls=me?.id===e.host_id&&!past?'<button type="button" class="community-event-edit" data-edit-event="'+esc(e.id)+'">Edit details</button>'+(e.recurrence_group_id?'<button type="button" class="community-event-cancel" data-cancel-series="'+esc(e.recurrence_group_id)+'">Cancel series</button>':"")+'<button type="button" class="community-event-cancel" data-cancel-event="'+esc(e.id)+'">Cancel event</button>':"";
    const commentsHtml=eventComments.map(x=>'<article class="community-event-comment"><div><strong>'+esc(names.get(x.user_id)||"Community member")+'</strong><time>'+esc(time(x.created_at))+'</time></div><p>'+esc(x.body)+'</p>'+(x.edited_at?'<small class="community-edited-label">Edited</small>':"")+(me?.id===x.user_id?'<button type="button" class="community-event-comment-delete" data-delete-event-comment="'+esc(x.id)+'">Delete</button>':"")+'</article>').join("");
    return '<article class="community-event-card" id="event-'+esc(e.id)+'"><div class="community-event-card-head"><span class="social-pill">'+esc(eventTypeLabels[e.event_type]||"Community event")+'</span>'+(e.circle_id&&circleNames.has(e.circle_id)?'<span class="social-pill">'+esc(circleNames.get(e.circle_id))+'</span>':'')+'<time>'+esc(dateLabel(e.starts_at))+'</time></div>'+hostControls+'<h3>'+esc(e.title)+'</h3><p>'+esc(e.description)+'</p>'+(e.capacity?'<p class="community-event-meta"><strong>RSVP limit:</strong> '+Number(e.capacity).toLocaleString()+'</p>':"")+(e.recurrence_group_id?'<p class="community-event-meta">Part of a '+esc(e.recurrence_rule)+" event series</p>":"")+(e.location?'<p class="community-event-meta"><strong>Where:</strong> '+esc(e.location)+'</p>':"")+(e.event_url?'<p><a href="'+esc(e.event_url)+'" target="_blank" rel="noopener noreferrer">Event details / join link</a></p>':"")+(me?'<div class="community-event-rsvp-counts"><span>'+going+' public going</span><span>'+interested+' public interested</span></div>'+(attendeeNames.length?'<div class="community-event-attendees"><strong>Members sharing attendance</strong>'+attendeeNames.map(a=>'<span>'+esc(a.name)+' · '+a.response+'</span>').join("")+'</div>':""):'<p class="social-muted">Sign in to view public RSVP counts and members who choose to share attendance.</p>')+(me&&!past?'<form class="community-event-rsvp-form" data-event-rsvp="'+esc(e.id)+'"><label><span>Your response</span><select name="response"><option value="none" '+(!mine||mine.response==="cancelled"?"selected":"")+'>Not attending</option><option value="going" '+(mine?.response==="going"?"selected":"")+'>Going</option><option value="interested" '+(mine?.response==="interested"?"selected":"")+'>Interested</option></select></label><label class="community-event-privacy"><input type="checkbox" name="show_attendance" '+(mine?.show_attendance?"checked":"")+'> Show my RSVP publicly</label><label class="community-event-privacy"><input type="checkbox" name="reminders_enabled" '+(mine?.reminders_enabled!==false?"checked":"")+'> Send me an in-app reminder within 24 hours</label><button type="submit" class="button button-outline">Save RSVP</button></form>':'<p class="social-muted">Sign in to RSVP and join the conversation.</p>')+'<section class="community-event-discussion"><h4>Event conversation</h4><div class="community-event-comments">'+(commentsHtml||'<p class="social-muted">No comments yet. Start the conversation.</p>')+'</div>'+(me?'<form class="community-event-comment-form" data-event-comment="'+esc(e.id)+'"><textarea name="body" maxlength="1000" required placeholder="Add a comment about this event…"></textarea><button type="submit" class="button button-outline">Comment</button></form>':"")+'</section></article>';
   }).join("");
   list.querySelectorAll("[data-edit-event]").forEach(btn=>btn.addEventListener("click",async()=>{const event=filteredEvents.find(e=>e.id===btn.dataset.editEvent);if(!event)return;const title=prompt("Update event title:",event.title);if(title===null)return;const description=prompt("Update event details:",event.description);if(description===null)return;if(title.trim().length<5||description.trim().length<10){alert("Title must be at least 5 characters and details at least 10.");return}btn.disabled=true;const result=await db.from("community_events").update({title:title.trim().slice(0,140),description:description.trim().slice(0,3000)}).eq("id",event.id).eq("host_id",me.id);if(result.error){btn.disabled=false;alert("Event could not be updated: "+result.error.message);return}await load()}));
   list.querySelectorAll("[data-cancel-series]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Cancel all future dates in this series? Members with RSVPs will be notified."))return;btn.disabled=true;const result=await db.from("community_events").update({status:"cancelled"}).eq("recurrence_group_id",btn.dataset.cancelSeries).eq("host_id",me.id).gte("starts_at",new Date().toISOString()).eq("status","published");if(result.error){btn.disabled=false;alert("The event series could not be cancelled: "+result.error.message);return}await load()}));
   list.querySelectorAll("[data-cancel-event]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Cancel this event? Members who RSVP’d will be notified."))return;btn.disabled=true;const result=await db.from("community_events").update({status:"cancelled"}).eq("id",btn.dataset.cancelEvent).eq("host_id",me.id);if(result.error){btn.disabled=false;alert("Event could not be cancelled: "+result.error.message);return}await load()}));
   list.querySelectorAll("[data-event-rsvp]").forEach(form=>form.addEventListener("submit",async ev=>{
    ev.preventDefault();const fd=new FormData(form),response=String(fd.get("response")||"none"),showAttendance=fd.get("show_attendance")==="on",eventId=form.dataset.eventRsvp,btn=form.querySelector('[type="submit"]');btn.disabled=true;
    let result;if(response==="none")result=await db.from("community_event_rsvps").delete().eq("event_id",eventId).eq("user_id",me.id);else result=await db.from("community_event_rsvps").upsert({event_id:eventId,user_id:me.id,response,show_attendance:showAttendance,reminders_enabled:fd.get("reminders_enabled")==="on"},{onConflict:"event_id,user_id"});
    btn.disabled=false;if(result.error){say(form,"Your RSVP could not be saved: "+result.error.message,"error");return}await load();
   }));
   list.querySelectorAll("[data-event-comment]").forEach(form=>form.addEventListener("submit",async ev=>{
    ev.preventDefault();const body=String(new FormData(form).get("body")||"").trim();if(!body||body.length>1000)return;const btn=form.querySelector('[type="submit"]');btn.disabled=true;const result=await db.from("community_event_comments").insert({event_id:form.dataset.eventComment,user_id:me.id,body});btn.disabled=false;if(result.error){say(form,"Your comment could not be posted: "+result.error.message,"error");return}await load();
   }));
   list.querySelectorAll("[data-delete-event-comment]").forEach(btn=>btn.addEventListener("click",async()=>{if(!confirm("Delete your comment?"))return;const result=await db.from("community_event_comments").delete().eq("id",btn.dataset.deleteEventComment).eq("user_id",me.id);if(result.error){alert("Comment could not be deleted: "+result.error.message);return}await load()}));
  }
  $("#communityEventsRefresh")?.addEventListener("click",load);
  $("#communityEventPeriod")?.addEventListener("change",load);
  $("#communityEventViewToggle")?.addEventListener("click",()=>{eventView=eventView==="list"?"calendar":"list";$("#communityEventViewToggle").textContent=eventView==="list"?"Calendar view":"List view";$("#communityEventViewToggle").setAttribute("aria-pressed",String(eventView==="calendar"));load()});
  ["communityEventSearch","communityEventTypeFilter","communityEventMonth","communityEventCircleFilter"].forEach(id=>$("#"+id)?.addEventListener(id==="communityEventSearch"?"input":"change",load));
  $("#communityEventClearFilters")?.addEventListener("click",()=>{if($("#communityEventSearch"))$("#communityEventSearch").value="";if($("#communityEventTypeFilter"))$("#communityEventTypeFilter").value="all";if($("#communityEventMonth"))$("#communityEventMonth").value="";if($("#communityEventCircleFilter"))$("#communityEventCircleFilter").value="all";load()});
  await load();
 }
 async function communityPage(){
  const root=$("#communityContent");if(!root||!db)return;
  const me=await currentUser();
  root.innerHTML='<section class="social-panel community-intro"><span class="eyebrow">THE CROWRULES COMMUNITY</span><h1>Listen. Talk. Connect.</h1><p class="social-muted">A place for podcast fans and creators to share what they are listening to, discuss episodes, and meet other members.</p><div class="social-actions"><a class="button button-outline" href="discover.html">Discover podcasts</a><a class="button button-outline" href="member.html">My profile</a></div></section><section class="social-panel community-activity-panel" id="communityActivityDashboard"><div class="community-activity-loading">Loading your activity…</div></section><section class="social-panel community-events-panel" id="communityEventsPanel"><div class="community-activity-loading">Loading community events…</div></section><div class="social-grid"><section class="social-panel"><div class="community-feed-head"><div><span class="eyebrow">MEMBER CONVERSATION</span><h2>Community feed</h2></div><span class="social-pill">Public posts</span></div><div id="communityComposer"></div><div class="community-search-tools"><label class="social-field"><span>Search public discussions</span><input id="communitySearchInput" type="search" maxlength="100" placeholder="Search words, questions, recommendations…" autocomplete="off"></label><label class="social-field"><span>Posted</span><select id="communityDateFilter"><option value="all">Any time</option><option value="7">Past 7 days</option><option value="30">Past 30 days</option><option value="90">Past 90 days</option><option value="365">Past year</option></select></label></div><p class="community-search-meta" id="communitySearchMeta" aria-live="polite">Search recent public conversations.</p><div class="community-feed-toolbar"><label><span>Feed</span><select id="communityFeedMode"><option value="all">All community</option><option value="following">Following</option><option value="saved">Saved posts</option></select></label><label><span>Collection</span><select id="communityCollectionFilter"><option value="all">All saved posts</option><option value="uncategorized">Uncategorized</option></select></label><label><span>Topic</span><select id="communityTopicFilter"><option value="">All topics</option><option value="introduction">Introductions</option><option value="question">Questions</option><option value="recommendation">Recommendations</option><option value="episode_discussion">Episode discussions</option><option value="general">General conversation</option></select></label><label><span>Sort discussions</span><select id="communitySort"><option value="newest">Newest first</option><option value="popular">Most engaging</option><option value="discussed">Most discussed</option></select></label><button type="button" class="community-feed-refresh" id="communityFeedRefresh">Refresh</button></div><section class="community-collections-panel" id="communityCollectionsPanel"><div class="community-collections-heading"><div><span class="eyebrow">YOUR LIBRARY</span><h3>Bookmark collections</h3><p class="social-muted">Organize saved discussions into private collections.</p></div></div><form id="communityCollectionForm" class="community-collection-form"><input name="name" maxlength="40" minlength="2" required placeholder="New collection name"><button class="button button-outline" type="submit">Create collection</button></form><div id="communityCollections" class="community-collections-list" aria-live="polite"></div></section><div id="communityFeed"><div class="social-empty">Loading conversations…</div></div></section><aside class="social-panel"><span class="eyebrow">MEMBERS</span><h2>Discover listeners</h2><label class="social-field community-directory-search"><span>Search members</span><input id="communityMemberSearch" type="search" maxlength="80" placeholder="Name, username, interest…"></label><label class="social-field community-directory-filter"><span>Member type</span><select id="communityMemberType"><option value="">All members</option></select></label><div class="community-directory-meta" id="communityDirectoryMeta" aria-live="polite"></div><div id="communityMembers"><p class="social-muted">Loading public profiles…</p></div><div class="community-guidelines"><strong>Community guidelines</strong><p>Be respectful, stay on topic, and only share content you have the right to post. Public posts and comments are visible to visitors.</p></div></aside></div>';
  await renderCommunityActivityDashboard(me);
  await renderCommunityEvents(me);
  if(!me){$("#communityCollectionsPanel")?.remove();$("#communityCollectionFilter")?.closest("label")?.remove()}
  const composer=$("#communityComposer");
  if(me){
   const p=await ensureProfile(me);
   composer.innerHTML='<form id="communityPostForm"><label class="social-field"><span>Start a conversation</span><textarea name="body" maxlength="1200" required placeholder="What are you listening to? Share a thought, question, or recommendation…"></textarea></label><div class="community-composer-options"><label class="social-field"><span>Topic</span><select name="topic"><option value="general">General conversation</option><option value="question">Question</option><option value="recommendation">Recommendation</option><option value="episode_discussion">Episode discussion</option></select></label><label class="social-field"><span>Post type</span><select name="post_type"><option value="discussion">Community discussion</option><option value="introduction">New member introduction</option></select></label></div><div class="community-composer-footer"><span class="social-muted">'+esc(p?.display_name||"Community Member")+' · Public post</span><button class="button button-red" type="submit">Post to community</button></div><div id="postMessage" class="social-message"></div></form>';
   $("#communityPostForm").addEventListener("submit",async ev=>{ev.preventDefault();const form=new FormData(ev.currentTarget),body=String(form.get("body")||"").trim();if(body.length<2)return;const btn=ev.currentTarget.querySelector("button[type=submit]");btn.disabled=true;const {error}=await db.from("cr_podcast_activity_v5").insert({user_id:me.id,activity_type:"community_post",payload:{body,topic:String(form.get("topic")||"general"),post_type:String(form.get("post_type")||"discussion"),display_name:p?.display_name||"Community Member",username:p?.username||null,avatar_url:p?.avatar_url||null},is_public:true});btn.disabled=false;if(error){say($("#postMessage"),error.message,"error");return}ev.currentTarget.reset();say($("#postMessage"),"Your post is live.","success");await renderFeed(me);await renderCommunityActivityDashboard(me)});
  }else composer.innerHTML='<div class="community-signin"><p>Join the conversation. Sign in to post, comment, and react.</p><a class="button button-red" href="login.html">Log in</a> <a class="text-link" href="signup.html">Create a free account</a></div>';
  await loadCommunityDirectory(me);
  let searchTimer=null;
  $("#communitySearchInput")?.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>renderFeed(me),180)});
  $("#communityDateFilter")?.addEventListener("change",()=>renderFeed(me));
  $("#communityCollectionFilter")?.addEventListener("change",()=>renderFeed(me));
  $("#communityCollectionForm")?.addEventListener("submit",async ev=>{ev.preventDefault();if(!me)return;const form=ev.currentTarget,name=String(new FormData(form).get("name")||"").trim();if(name.length<2||name.length>40)return;const btn=form.querySelector("button");btn.disabled=true;const r=await db.from("community_collections").insert({user_id:me.id,name});btn.disabled=false;if(r.error){say($("#communityCollections"),r.error.code==="23505"?"You already have a collection with that name.":"The collection could not be created: "+r.error.message,"error");return}form.reset();await renderFeed(me);await renderCommunityActivityDashboard(me)});
  $("#communityFeedMode")?.addEventListener("change",()=>{const cf=$("#communityCollectionFilter");if(cf)cf.disabled=$("#communityFeedMode").value!=="saved";renderFeed(me)});
  $("#communityTopicFilter")?.addEventListener("change",()=>renderFeed(me));
  $("#communitySort")?.addEventListener("change",()=>renderFeed(me));
  $("#communityFeedRefresh")?.addEventListener("click",()=>renderFeed(me));
  window.addEventListener("focus",()=>renderFeed(me));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)renderFeed(me)});
  await renderFeed(me);await renderCommunityActivityDashboard(me);
 }
 async function loadCommunityDirectory(me){
  const host=$("#communityMembers"),search=$("#communityMemberSearch"),type=$("#communityMemberType"),meta=$("#communityDirectoryMeta");
  if(!host)return;
  host.innerHTML='<p class="social-muted">Loading public members…</p>';
  const [peopleResult,richProfiles,memberBlocks,directBlocks,followingResult,incomingResult]=await Promise.all([
   db.from("community_profiles").select("id,display_name,username,avatar_url,bio,member_type,role,interests,updated_at").eq("is_public",true).order("updated_at",{ascending:false}).limit(100),
   db.from("podcast_member_profiles").select("user_id,interests,activity_public").eq("is_public",true).limit(100),
   me?db.from("podcast_member_blocks").select("blocked_user_id").eq("blocker_user_id",me.id):Promise.resolve({data:[]}),
   me?db.from("podcast_direct_blocks").select("blocked_user_id").eq("blocker_id",me.id):Promise.resolve({data:[]}),
   me?db.from("community_follows").select("followed_id").eq("follower_id",me.id):Promise.resolve({data:[]}),
   me?db.from("community_follows").select("follower_id").eq("followed_id",me.id):Promise.resolve({data:[]})
  ]);
  if(peopleResult.error){host.innerHTML='<div class="social-empty">Public member directory is temporarily unavailable: '+esc(peopleResult.error.message)+'</div>';return}
  if(memberBlocks.error||directBlocks.error||followingResult.error||incomingResult.error){host.innerHTML='<div class="social-empty">Member discovery could not safely load your connection and block settings. Please refresh and try again.</div>';return}
  const hidden=new Set([...(memberBlocks.data||[]).map(x=>x.blocked_user_id),...(directBlocks.data||[]).map(x=>x.blocked_user_id)]);
  const richer=new Map((richProfiles.data||[]).map(x=>[x.user_id,x]));
  const people=(peopleResult.data||[]).filter(p=>p.id!==me?.id&&!hidden.has(p.id)).map(p=>{
   const profile=richer.get(p.id);
   const interests=profile?(profile.activity_public?String(profile.interests||"").split(",").map(x=>x.trim()).filter(Boolean):[]):(p.interests||[]);
   return {...p,interests};
  });
  const following=new Set((followingResult.data||[]).map(x=>x.followed_id));
  const followers=new Set((incomingResult.data||[]).map(x=>x.follower_id));
  const ownProfile=me?await db.from("podcast_member_profiles").select("interests").eq("user_id",me.id).maybeSingle():{data:null};
  const legacyProfile=me?await db.from("community_profiles").select("interests").eq("id",me.id).maybeSingle():{data:null};
  const ownValues=ownProfile.data?.interests?String(ownProfile.data.interests).split(","):(legacyProfile.data?.interests||[]);
  const ownInterests=ownValues.map(x=>String(x).toLowerCase().trim()).filter(Boolean);
  const sharedCount=p=>(p.interests||[]).filter(x=>ownInterests.includes(String(x).toLowerCase().trim())).length;
  const types=[...new Set(people.map(p=>p.member_type||p.role).filter(Boolean))].sort();
  type.innerHTML='<option value="">All members</option>'+types.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join("");
  function render(){
   const q=(search.value||"").trim().toLowerCase(),selected=type.value;
   const filtered=people.filter(p=>{
    const searchable=[p.display_name,p.username,p.bio,p.member_type,p.role,...(p.interests||[])].join(" ").toLowerCase();
    return (!q||searchable.includes(q))&&(!selected||(p.member_type||p.role)===selected);
   }).sort((a,b)=>sharedCount(b)-sharedCount(a)||new Date(b.updated_at)-new Date(a.updated_at));
   meta.textContent=filtered.length+" public "+(filtered.length===1?"member":"members")+(ownInterests.length?" · suggestions consider shared interests":"");
   host.innerHTML=filtered.slice(0,40).map(p=>{
    const common=(p.interests||[]).filter(x=>ownInterests.includes(String(x).toLowerCase().trim())).slice(0,3);
    const relation=following.has(p.id)?"Following":followers.has(p.id)?"Follows you":"";
    const action=me?'<button type="button" class="community-directory-follow" data-follow-member="'+esc(p.id)+'" data-following="'+(following.has(p.id)?"true":"false")+'">'+(following.has(p.id)?"Following · Unfollow":"Follow")+'</button><a class="community-directory-message" href="messages.html?to='+encodeURIComponent(p.id)+'">Message</a>':'<a class="community-directory-message" href="login.html">Log in to connect</a>';
    return '<article class="community-directory-card"><img class="social-avatar" src="'+esc(p.avatar_url||fallback)+'" alt=""><div class="community-directory-copy"><strong>'+esc(p.display_name||"Community Member")+'</strong><small>'+(p.username?'@'+esc(p.username):esc(p.member_type||p.role||"CrowRules member"))+'</small><p>'+esc((p.bio||"A member of the CrowRules community.").slice(0,110))+'</p>'+(common.length?'<small class="community-shared-interests">Shared interests: '+esc(common.join(", "))+'</small>':'')+(relation?'<small class="community-relation">'+esc(relation)+'</small>':'')+'<div class="community-directory-actions"><a href="member.html?id='+encodeURIComponent(p.id)+'">View profile</a>'+action+'</div></div></article>';
   }).join("")||'<div class="social-empty">'+(q||selected?"No public members match those filters.":"Public profiles will appear here when members opt in.")+'</div>';
   host.querySelectorAll("[data-follow-member]").forEach(btn=>btn.addEventListener("click",async()=>{
    if(!me){location.href="login.html";return}
    const id=btn.dataset.followMember,isFollowing=btn.dataset.following==="true";btn.disabled=true;
    const result=isFollowing?await db.from("community_follows").delete().eq("follower_id",me.id).eq("followed_id",id):await db.from("community_follows").insert({follower_id:me.id,followed_id:id});
    if(result.error){btn.disabled=false;meta.textContent="Connection could not be updated: "+result.error.message;return}
    if(isFollowing)following.delete(id);else following.add(id);
    render();
   }));
  }
  search.addEventListener("input",render);type.addEventListener("change",render);render();
 }
 async function renderFeed(me){
  const feed=$("#communityFeed");if(!feed)return;
  const mode=$("#communityFeedMode")?.value||"all",topic=$("#communityTopicFilter")?.value||"",sort=$("#communitySort")?.value||"newest";
  const collectionFilter=$("#communityCollectionFilter")?.value||"all";
  const search=String($("#communitySearchInput")?.value||"").trim().toLocaleLowerCase();
  const dateDays=Number($("#communityDateFilter")?.value||0);
  const cutoff=dateDays?Date.now()-dateDays*86400000:0;
  const [ev,mb,dbb,follow,saves,collectionResult]=await Promise.all([
   db.from("cr_podcast_activity_v5").select("id,user_id,activity_type,payload,created_at").eq("is_public",true).in("activity_type",["community_post","community_comment","community_reaction"]).order("created_at",{ascending:false}).limit(1000),
   me?db.from("podcast_member_blocks").select("blocker_user_id,blocked_user_id").or("blocker_user_id.eq."+me.id+",blocked_user_id.eq."+me.id):Promise.resolve({data:[]}),
   me?db.from("podcast_direct_blocks").select("blocker_id,blocked_user_id").or("blocker_id.eq."+me.id+",blocked_user_id.eq."+me.id):Promise.resolve({data:[]}),
   me&&mode==="following"?db.from("community_follows").select("followed_id").eq("follower_id",me.id):Promise.resolve({data:[]}),
   me?db.from("community_saves").select("item_id,collection_id").eq("user_id",me.id).eq("item_type","posts"):Promise.resolve({data:[]}),
   me?db.from("community_collections").select("id,name,description,sort_order,created_at").eq("user_id",me.id).order("sort_order").order("created_at"):Promise.resolve({data:[]})
  ]);
  if(ev.error){feed.innerHTML='<div class="social-empty">The community feed could not load: '+esc(ev.error.message)+'</div>';return}
  if(mb.error||dbb.error||(mode==="following"&&follow.error)||saves.error||(me&&collectionResult.error)){feed.innerHTML='<div class="social-empty">Your feed filters and privacy settings could not be loaded safely. Refresh and try again.</div>';return}
  const hidden=new Set();
  (mb.data||[]).forEach(x=>{const id=x.blocker_user_id===me?.id?x.blocked_user_id:x.blocker_user_id;if(id)hidden.add(id)});
  (dbb.data||[]).forEach(x=>{const id=x.blocker_id===me?.id?x.blocked_user_id:x.blocker_id;if(id)hidden.add(id)});
  const all=(ev.data||[]).filter(x=>!hidden.has(x.user_id));
  const savedRows=saves.data||[],saved=new Set(savedRows.map(x=>String(x.item_id))),saveByPost=new Map(savedRows.map(x=>[String(x.item_id),x]));
  const collectionRows=collectionResult.data||[];
  const collectionSelect=$("#communityCollectionFilter");
  if(collectionSelect){
   const keep=collectionSelect.value||"all";
   collectionSelect.innerHTML='<option value="all">All saved posts</option><option value="uncategorized">Uncategorized</option>'+collectionRows.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join("");
   collectionSelect.value=[...collectionSelect.options].some(o=>o.value===keep)?keep:"all";
   collectionSelect.disabled=mode!=="saved";
  }
  const manager=$("#communityCollections");
  if(manager){
   const counts=new Map();savedRows.forEach(x=>counts.set(x.collection_id||"uncategorized",(counts.get(x.collection_id||"uncategorized")||0)+1));
   manager.innerHTML=collectionRows.length?collectionRows.map(c=>'<div class="community-collection-item"><span><strong>'+esc(c.name)+'</strong><small>'+(counts.get(c.id)||0)+' saved posts</small></span><div><button type="button" data-rename-collection="'+esc(c.id)+'">Rename</button><button type="button" data-delete-collection="'+esc(c.id)+'">Delete</button></div></div>').join(""):'<p class="social-muted">No collections yet. Create one to organize your saved discussions.</p>';
   manager.querySelectorAll("[data-rename-collection]").forEach(b=>b.addEventListener("click",async()=>{const c=collectionRows.find(x=>x.id===b.dataset.renameCollection);if(!c)return;const name=prompt("Rename collection:",c.name);if(name===null)return;const clean=name.trim();if(clean.length<2||clean.length>40){alert("Collection names must be 2–40 characters.");return}const r=await db.from("community_collections").update({name:clean,updated_at:new Date().toISOString()}).eq("id",c.id).eq("user_id",me.id);if(r.error){say(manager,r.error.code==="23505"?"You already have a collection with that name.":"Could not rename collection: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
   manager.querySelectorAll("[data-delete-collection]").forEach(b=>b.addEventListener("click",async()=>{const c=collectionRows.find(x=>x.id===b.dataset.deleteCollection);if(!c||!confirm('Delete "'+c.name+'"? Its saved posts will remain in Uncategorized.'))return;const r=await db.from("community_collections").delete().eq("id",c.id).eq("user_id",me.id);if(r.error){say(manager,"Could not delete collection: "+r.error.message,"error");return}if(collectionSelect?.value===c.id)collectionSelect.value="uncategorized";await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  }
  if(mode==="saved"&&saved.size){
   const loaded=new Set(all.filter(x=>x.activity_type==="community_post").map(x=>String(x.id)));
   const missing=[...saved].filter(id=>!loaded.has(id));
   if(missing.length){
    const extra=await db.from("cr_podcast_activity_v5").select("id,user_id,activity_type,payload,created_at").in("id",missing).eq("activity_type","community_post").eq("is_public",true);
    if(extra.error){feed.innerHTML='<div class="social-empty">Saved posts could not be loaded. Please refresh.</div>';return}
    all.push(...(extra.data||[]).filter(x=>!hidden.has(x.user_id)));
   }
  }
  const followed=new Set((follow.data||[]).map(x=>x.followed_id));
  let posts=all.filter(x=>x.activity_type==="community_post");
  if(mode==="following")posts=posts.filter(x=>followed.has(x.user_id));
  if(mode==="saved")posts=posts.filter(x=>saved.has(String(x.id))&&(collectionFilter==="all"||(collectionFilter==="uncategorized"?!saveByPost.get(String(x.id))?.collection_id:saveByPost.get(String(x.id))?.collection_id===collectionFilter)));
  if(topic==="introduction")posts=posts.filter(x=>x.payload?.post_type==="introduction");
  else if(topic)posts=posts.filter(x=>(x.payload?.topic||"general")===topic&&x.payload?.post_type!=="introduction");
  if(cutoff)posts=posts.filter(x=>new Date(x.created_at).getTime()>=cutoff);
  if(search)posts=posts.filter(x=>String(x.payload?.body||"").toLocaleLowerCase().includes(search));
  const meta=$("#communitySearchMeta");
  if(meta)meta.textContent=(search||dateDays?"Found "+posts.length+" matching public discussion"+(posts.length===1?"":"s")+". ":"Showing ")+ "Search covers up to the latest 1,000 public community activity records.";
  const comments=all.filter(x=>x.activity_type==="community_comment"),reactions=all.filter(x=>x.activity_type==="community_reaction");
  const counts=post=>({comments:comments.filter(x=>x.payload?.post_id===post.id).length,reactions:reactions.filter(x=>x.payload?.post_id===post.id).length});
  posts.sort((a,b)=>sort==="popular"?((counts(b).comments+counts(b).reactions)-(counts(a).comments+counts(a).reactions)||new Date(b.created_at)-new Date(a.created_at)):sort==="discussed"?(counts(b).comments-counts(a).comments||new Date(b.created_at)-new Date(a.created_at)):new Date(b.created_at)-new Date(a.created_at));
  if(!posts.length){feed.innerHTML='<div class="social-empty">'+(search||dateDays?"No public discussions match those search and date filters. Try different words or a wider date range.":mode==="following"?"No posts from members you follow yet. Follow members to build your personal feed.":mode==="saved"?(collectionFilter!=="all"?"No saved discussions are in this collection yet.":"You haven't saved any public community posts yet."):"No conversations match this topic yet. Start one!")+'</div>';return}
  const ids=[...new Set([...posts,...comments].map(x=>x.user_id))],profiles=new Map();
  if(ids.length){const {data}=await db.from("community_profiles").select("id,display_name,username,avatar_url").eq("is_public",true).in("id",ids);(data||[]).forEach(p=>profiles.set(p.id,p))}
  const labels={general:"General",question:"Question",recommendation:"Recommendation",episode_discussion:"Episode discussion"};
  feed.innerHTML=posts.slice(0,50).map(post=>{
   const payload=post.payload||{},profile=profiles.get(post.user_id)||{},own=me?.id===post.user_id;
   const pc=comments.filter(c=>c.payload?.post_id===post.id),pr=reactions.filter(r=>r.payload?.post_id===post.id),liked=!!me&&pr.some(r=>r.user_id===me.id),isSaved=saved.has(String(post.id)),intro=payload.post_type==="introduction";
   const commentHtml=pc.map(c=>{const cp=profiles.get(c.user_id)||{},mine=me?.id===c.user_id;return '<div class="community-comment"><strong>'+esc(cp.display_name||"Community member")+'</strong><span class="social-muted"> · '+esc(time(c.created_at))+'</span><p>'+esc(c.payload?.body||"")+(c.payload?.edited_at?'<small class="community-edited-label">Edited</small>':"")+'</p>'+(mine?'<div class="community-content-tools"><button type="button" data-edit-comment="'+esc(c.id)+'">Edit</button><button type="button" data-delete-comment="'+esc(c.id)+'">Delete</button><span class="social-muted">Your comment</span></div>':(me?'<button type="button" class="community-report" data-report-type="comment" data-report-id="'+esc(c.id)+'">Report</button>':''))+'</div>'}).join("");
   return '<article class="community-post" id="post-'+esc(post.id)+'" data-post-id="'+esc(post.id)+'"><div class="social-row community-post-author"><img class="social-avatar" src="'+esc(profile.avatar_url||fallback)+'" alt=""><div><strong>'+esc(profile.display_name||"Community member")+'</strong><p>'+(profile.username?'@'+esc(profile.username)+' · ':'')+esc(time(post.created_at))+'</p></div><span class="social-pill">'+(intro?"New member introduction":esc(labels[payload.topic]||"Community"))+'</span></div><div class="community-post-body">'+esc(payload.body||"")+(payload.edited_at?'<small class="community-edited-label">Edited</small>':"")+'</div><div class="community-post-actions"><button class="community-action '+(liked?'is-active':'')+'" data-react="'+esc(post.id)+'" aria-pressed="'+(liked?'true':'false')+'">♥ <span>'+pr.length+'</span></button><span class="social-muted">'+pc.length+' comments</span>'+(me?'<button type="button" class="community-action community-save-post '+(isSaved?'is-active':'')+'" data-save-post="'+esc(post.id)+'" aria-pressed="'+(isSaved?'true':'false')+'">'+(isSaved?"Saved":"Save post")+'</button>':'')+(mode==="saved"&&me?'<label class="community-post-collection"><span>Collection</span><select data-move-save="'+esc(post.id)+'"><option value="uncategorized"'+(!saveByPost.get(String(post.id))?.collection_id?' selected':'')+'>Uncategorized</option>'+collectionRows.map(c=>'<option value="'+esc(c.id)+'"'+(saveByPost.get(String(post.id))?.collection_id===c.id?' selected':'')+'>'+esc(c.name)+'</option>').join("")+'</select></label>':'')+'<a class="community-action community-open-discussion" href="community.html#post-'+esc(post.id)+'">Open discussion</a><button type="button" class="community-action" data-share="'+esc(post.id)+'">Share</button>'+(own?'<span class="social-muted">Your post</span><button type="button" class="community-action" data-edit-post="'+esc(post.id)+'">Edit</button><button type="button" class="community-action" data-delete-post="'+esc(post.id)+'">Delete</button>':(me?'<button type="button" class="community-action" data-block="'+esc(post.user_id)+'">Block member</button>':'')+'<button type="button" class="community-report" data-report-type="post" data-report-id="'+esc(post.id)+'">Report</button>')+'</div><div class="community-comments">'+(commentHtml||'<p class="social-muted community-no-comments">Be the first to comment.</p>')+'</div>'+(me?'<form class="community-comment-form" data-comment="'+esc(post.id)+'"><input name="body" maxlength="500" required placeholder="Write a comment…"><button type="submit" aria-label="Send comment">Send</button></form>':'<p class="social-muted community-login-note"><a href="login.html">Log in</a> to join the discussion.</p>')+'</article>';
  }).join("");
  if(location.hash.startsWith("#post-")){
   requestAnimationFrame(()=>document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({behavior:"smooth",block:"start"}));
  }
  feed.querySelectorAll("[data-report-type]").forEach(b=>b.addEventListener("click",()=>reportContent(b.dataset.reportType,b.dataset.reportId)));
  feed.querySelectorAll("[data-edit-post]").forEach(b=>b.addEventListener("click",()=>{
   const post=all.find(x=>String(x.id)===b.dataset.editPost);if(!post||post.user_id!==me?.id)return;
   const article=b.closest(".community-post"),body=article?.querySelector(".community-post-body");if(!body||body.querySelector("form"))return;
   const original=String(post.payload?.body||"");
   body.innerHTML='<form class="community-inline-editor" data-edit-post-form><label><span>Edit your post</span><textarea name="body" maxlength="1200" minlength="2" required>'+esc(original)+'</textarea></label><div class="community-inline-editor-actions"><button type="submit" class="button button-red">Save changes</button><button type="button" class="community-editor-cancel">Cancel</button><span class="social-muted">2–1,200 characters</span></div><p class="social-message" aria-live="polite"></p></form>';
   const form=body.querySelector("form"),textarea=form.querySelector("textarea");textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);
   form.querySelector(".community-editor-cancel").addEventListener("click",()=>renderFeed(me));
   form.addEventListener("submit",async ev=>{ev.preventDefault();const clean=textarea.value.trim(),submit=form.querySelector('[type="submit"]'),message=form.querySelector(".social-message");if(clean.length<2||clean.length>1200){say(message,"Posts must be between 2 and 1,200 characters.","error");return}submit.disabled=true;const r=await db.from("cr_podcast_activity_v5").update({payload:{...post.payload,body:clean,edited_at:new Date().toISOString()}}).eq("id",post.id).eq("user_id",me.id).eq("activity_type","community_post");if(r.error){submit.disabled=false;say(message,"Your post could not be updated: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)});
  }));
  feed.querySelectorAll("[data-delete-post]").forEach(b=>b.addEventListener("click",async()=>{const post=all.find(x=>String(x.id)===b.dataset.deletePost);if(!post||post.user_id!==me?.id)return;if(!confirm("Delete this post? This cannot be undone. Existing comments and reactions will remain in the activity record but will no longer appear in the feed."))return;const r=await db.from("cr_podcast_activity_v5").delete().eq("id",post.id).eq("user_id",me.id).eq("activity_type","community_post");if(r.error){say(feed,"Your post could not be deleted: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  feed.querySelectorAll("[data-edit-comment]").forEach(b=>b.addEventListener("click",()=>{
   const comment=comments.find(x=>String(x.id)===b.dataset.editComment);if(!comment||comment.user_id!==me?.id)return;
   const card=b.closest(".community-comment"),paragraph=card?.querySelector("p");if(!card||!paragraph||card.querySelector("form"))return;
   const original=String(comment.payload?.body||"");
   const form=document.createElement("form");form.className="community-inline-editor";form.innerHTML='<label><span>Edit your comment</span><textarea name="body" maxlength="500" minlength="1" required>'+esc(original)+'</textarea></label><div class="community-inline-editor-actions"><button type="submit" class="button button-red">Save changes</button><button type="button" class="community-editor-cancel">Cancel</button><span class="social-muted">1–500 characters</span></div><p class="social-message" aria-live="polite"></p>';
   paragraph.hidden=true;paragraph.after(form);const textarea=form.querySelector("textarea");textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);
   form.querySelector(".community-editor-cancel").addEventListener("click",()=>renderFeed(me));
   form.addEventListener("submit",async ev=>{ev.preventDefault();const clean=textarea.value.trim(),submit=form.querySelector('[type="submit"]'),message=form.querySelector(".social-message");if(clean.length<1||clean.length>500){say(message,"Comments must be between 1 and 500 characters.","error");return}submit.disabled=true;const r=await db.from("cr_podcast_activity_v5").update({payload:{...comment.payload,body:clean,edited_at:new Date().toISOString()}}).eq("id",comment.id).eq("user_id",me.id).eq("activity_type","community_comment");if(r.error){submit.disabled=false;say(message,"Your comment could not be updated: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)});
  }));
  feed.querySelectorAll("[data-delete-comment]").forEach(b=>b.addEventListener("click",async()=>{const comment=comments.find(x=>String(x.id)===b.dataset.deleteComment);if(!comment||comment.user_id!==me?.id)return;if(!confirm("Delete your comment? This cannot be undone."))return;const r=await db.from("cr_podcast_activity_v5").delete().eq("id",comment.id).eq("user_id",me.id).eq("activity_type","community_comment");if(r.error){say(feed,"Your comment could not be deleted: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  feed.querySelectorAll("[data-share]").forEach(b=>b.addEventListener("click",async()=>{const url=location.origin+location.pathname+"#post-"+b.dataset.share;try{await navigator.clipboard.writeText(url);say(feed,"Post link copied. Share it with your community.","success")}catch(_){window.prompt("Copy this community post link:",url)}}));
  feed.querySelectorAll("[data-save-post]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.savePost,was=b.getAttribute("aria-pressed")==="true";b.disabled=true;const r=was?await db.from("community_saves").delete().eq("user_id",me.id).eq("item_type","posts").eq("item_id",id):await db.from("community_saves").insert({user_id:me.id,item_type:"posts",item_id:id});if(r.error){b.disabled=false;say(feed,"This post could not be saved: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  feed.querySelectorAll("[data-move-save]").forEach(sel=>sel.addEventListener("change",async()=>{const id=sel.dataset.moveSave,value=sel.value;sel.disabled=true;const r=await db.from("community_saves").update({collection_id:value==="uncategorized"?null:value}).eq("user_id",me.id).eq("item_type","posts").eq("item_id",id);if(r.error){say(feed,"This bookmark could not be moved: "+r.error.message,"error");await renderFeed(me);await renderCommunityActivityDashboard(me);return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  feed.querySelectorAll("[data-block]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.block;if(!me||id===me.id)return;if(!confirm("Block this member? Their posts and comments will be hidden from your feed, and yours from theirs."))return;const r=await db.from("podcast_member_blocks").insert({blocker_user_id:me.id,blocked_user_id:id});if(r.error){say(feed,"The member could not be blocked: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  feed.querySelectorAll("[data-react]").forEach(b=>b.addEventListener("click",async()=>{if(!me){location.href="login.html";return}const id=b.dataset.react;if(reactions.some(r=>r.user_id===me.id&&r.payload?.post_id===id)){say(feed,"You have already liked this post.");return}b.disabled=true;const r=await db.from("cr_podcast_activity_v5").insert({user_id:me.id,activity_type:"community_reaction",payload:{post_id:id,reaction:"like"},is_public:true});if(r.error){b.disabled=false;say(feed,"Your reaction could not be saved: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
  feed.querySelectorAll("[data-comment]").forEach(form=>form.addEventListener("submit",async ev=>{ev.preventDefault();const body=String(new FormData(form).get("body")||"").trim();if(!body)return;const p=await ensureProfile(me),b=form.querySelector("button");b.disabled=true;const r=await db.from("cr_podcast_activity_v5").insert({user_id:me.id,activity_type:"community_comment",payload:{post_id:form.dataset.comment,body,display_name:p?.display_name||"Community Member"},is_public:true});if(r.error){b.disabled=false;say(feed,"Your comment could not be posted: "+r.error.message,"error");return}await renderFeed(me);await renderCommunityActivityDashboard(me)}));
 }
 async function profilePage(){
  const root=$("#memberContent");if(!root||!db)return;
  const me=await currentUser(),target=new URLSearchParams(location.search).get("id")||me?.id;
  if(!target){root.innerHTML='<section class="social-panel"><h1>Your CrowRules profile</h1><p>Sign in to create and manage your member profile.</p><a class="button button-red" href="login.html">Log in</a> <a href="signup.html">Create a free account</a></section>';return}
  const own=!!me&&me.id===target;
  const fields="user_id,display_name,username,bio,avatar_url,badge,is_public,activity_public,network_public,followers_public,following_public,tagline,location,website_url,cover_url,mood,interests,favorite_music,favorite_movies,favorite_games,profile_theme,featured_achievement,community_achievements_public,social_links,branch_affiliations,creator_portfolio";
  let {data:profile,error}=await db.from("podcast_member_profiles").select(fields).eq("user_id",target).maybeSingle();
  if(error){root.innerHTML='<div class="social-empty">Member profile could not be loaded: '+esc(error.message)+'</div>';return}
  if(!profile&&own){
   const name=me.user_metadata?.display_name||me.user_metadata?.full_name||me.user_metadata?.name||"CrowRules Member";
   const created=await db.from("podcast_member_profiles").insert({user_id:me.id,display_name:name,is_public:false,activity_public:false,network_public:false,followers_public:false,following_public:false,social_links:{},branch_affiliations:[],creator_portfolio:[]}).select(fields).single();
   profile=created.data;error=created.error;
   if(error){root.innerHTML='<div class="social-empty">Your profile could not be initialized: '+esc(error.message)+'</div>';return}
  }
  if(!profile&&!own){
   const legacy=await db.from("community_profiles").select("id,display_name,username,bio,avatar_url,website,location,member_type,is_public").eq("id",target).maybeSingle();
   if(legacy.data?.is_public)profile={user_id:target,display_name:legacy.data.display_name,username:legacy.data.username,bio:legacy.data.bio,avatar_url:legacy.data.avatar_url,website_url:legacy.data.website,location:legacy.data.location,interests:null,is_public:true,activity_public:false,network_public:false,followers_public:false,following_public:false,social_links:{},badge:legacy.data.member_type};
  }
  if(!profile){root.innerHTML='<div class="social-empty">This member profile is private or unavailable.</div>';return}
  const isPublic=profile.is_public===true;
  if(!own&&!isPublic){root.innerHTML='<div class="social-empty">This member has chosen to keep their profile private.</div>';return}
  const canShowNetwork=own||(isPublic&&profile.network_public===true);
  const canShowActivity=own||(isPublic&&profile.activity_public===true);
  const [{data:stats},{data:listening},{data:unlocks},{data:communityEarned}]=await Promise.all([
   canShowNetwork?db.from("podcast_member_profile_stats").select("published_podcasts,published_episodes,total_plays,member_followers,member_following,episode_comments,episode_reactions,profile_views,listening_seconds,crowpoints").eq("user_id",target).maybeSingle():Promise.resolve({data:null}),
   own||isPublic?db.from("podcast_member_listening_profiles").select("display_name,bio,avatar_url,is_public,show_followed_shows,show_public_playlists").eq("user_id",target).maybeSingle():Promise.resolve({data:null}),
   canShowNetwork?db.from("podcast_profile_achievement_unlocks").select("achievement_key,unlocked_at").eq("user_id",target).order("unlocked_at",{ascending:false}).limit(24):Promise.resolve({data:[]}),
   (own||(isPublic&&profile.community_achievements_public===true))?db.from("community_member_achievements").select("achievement_id,awarded_at").eq("user_id",target).order("awarded_at",{ascending:false}).limit(24):Promise.resolve({data:[]})
  ]);
  const keys=(unlocks||[]).map(x=>x.achievement_key);
  const communityIds=(communityEarned||[]).map(x=>x.achievement_id);
  const communityDefs=communityIds.length?await db.from("community_achievements").select("id,title,description,icon").in("id",communityIds):{data:[]};
  const communityMap=new Map((communityDefs.data||[]).map(x=>[x.id,x]));
  let achievementDefs=[];
  if(keys.length){const result=await db.from("podcast_badge_catalog").select("badge_key,name,description,icon,category").eq("is_active",true).in("badge_key",keys);achievementDefs=result.data||[]}
  const achievementMap=new Map(achievementDefs.map(x=>[x.badge_key,x]));
  const [{count:followers},{count:following}]=canShowNetwork?await Promise.all([
   db.from("community_follows").select("*",{count:"exact",head:true}).eq("followed_id",target),
   db.from("community_follows").select("*",{count:"exact",head:true}).eq("follower_id",target)
  ]):[{count:null},{count:null}];
  let followingMe=false,isBlocked=false;
  if(me&&!own){
   const [{data:follow},{data:block}]=await Promise.all([
    db.from("community_follows").select("follower_id").eq("follower_id",me.id).eq("followed_id",target).maybeSingle(),
    db.from("podcast_member_blocks").select("id").eq("blocker_user_id",me.id).eq("blocked_user_id",target).maybeSingle()
   ]);followingMe=!!follow;isBlocked=!!block;
  }
  const avatar=profile.avatar_url||fallback;
  const minutes=Math.floor((Number(stats?.listening_seconds)||0)/60);
  const statCards=stats?[
   ["Published shows",stats.published_podcasts],["Published episodes",stats.published_episodes],["Recorded plays",stats.total_plays],["Listening time",minutes+" min"],["CrowPoints",stats.crowpoints]
  ]:[];
  const socialLinks=profile.social_links&&typeof profile.social_links==="object"?profile.social_links:{};
  root.innerHTML=
   '<section class="social-panel member-profile-hero">'+
    (profile.cover_url?'<img class="social-cover" src="'+esc(profile.cover_url)+'" alt="Profile cover">':'')+
    '<div class="social-row"><img class="social-avatar member-profile-avatar" src="'+esc(avatar)+'" alt="">'+
     '<div class="member-profile-heading"><span class="eyebrow">CROWRULES MEMBER</span><h1>'+esc(profile.display_name||"Community Member")+'</h1>'+
      (profile.username?'<p>@'+esc(profile.username)+'</p>':'')+
      (profile.tagline?'<p>'+esc(profile.tagline)+'</p>':'')+
      (profile.badge?'<span class="social-pill">'+esc(profile.badge)+'</span>':'')+
     '</div></div>'+
    (profile.bio?'<p class="member-profile-bio">'+esc(profile.bio)+'</p>':'<p class="social-muted">This member has not added a bio yet.</p>')+
    '<div class="member-profile-meta">'+(profile.location?'<span>⌖ '+esc(profile.location)+'</span>':'')+(profile.website_url?'<a href="'+esc(profile.website_url)+'" target="_blank" rel="noopener noreferrer">Website ↗</a>':'')+'</div>'+
    (canShowNetwork?'<div class="social-muted">'+(own||profile.followers_public?(followers??0)+' followers':'')+(own||profile.following_public?' · '+(following??0)+' following':'')+(stats?' · '+Number(stats.profile_views||0)+' profile views':'')+'</div>':'')+
    '<div class="social-actions">'+(own?'<button class="button button-red" id="editProfile">Edit profile</button>':'<button class="button button-red" id="followMember">'+(followingMe?'Following · Unfollow':'Follow member')+'</button>'+(me?'<a class="button button-outline" href="messages.html?to='+encodeURIComponent(target)+'">Message</a><button class="button button-outline" id="blockMember">'+(isBlocked?'Unblock member':'Block member')+'</button>':''))+'</div>'+
    '<div id="profileMessage" class="social-message"></div>'+
   '</section>'+
   (statCards.length?'<section class="social-panel"><span class="eyebrow">MEMBER ACTIVITY</span><h2>Profile statistics</h2><div class="member-stat-grid">'+statCards.map(x=>'<div class="member-stat"><strong>'+esc(Number(x[1]||0).toLocaleString())+'</strong><span>'+esc(x[0])+'</span></div>').join('')+'</div></section>':'')+
   (communityEarned?.length?'<section class="social-panel"><span class="eyebrow">COMMUNITY REPUTATION</span><h2>Community achievements</h2><p class="social-muted">Earned through thoughtful public posts and comments.</p><div class="member-achievement-grid">'+communityEarned.map(x=>{const a=communityMap.get(x.achievement_id);return a?'<div class="member-achievement"><span>'+esc(a.icon||"🏅")+'</span><div><strong>'+esc(a.title)+'</strong><p>'+esc(a.description||"Achievement earned")+'</p></div></div>':""}).join("")+'</div></section>':"")+
   (unlocks?.length?'<section class="social-panel"><span class="eyebrow">MILESTONES</span><h2>Achievements</h2><div class="member-achievement-grid">'+unlocks.map(x=>{const a=achievementMap.get(x.achievement_key);return a?'<div class="member-achievement"><span>'+esc(a.icon||"🏅")+'</span><div><strong>'+esc(a.name)+'</strong><p>'+esc(a.description||"Achievement unlocked")+'</p></div></div>':''}).join('')+'</div></section>':'')+
   '<section class="social-panel"><span class="eyebrow">LISTENING PROFILE</span><h2>Listening preferences</h2>'+
    (canShowActivity&&profile.interests?'<p><strong>Interests:</strong> '+esc(profile.interests)+'</p>':'')+
    (canShowActivity&&profile.favorite_music?'<p><strong>Favorite music:</strong> '+esc(profile.favorite_music)+'</p>':'')+
    (canShowActivity&&profile.favorite_movies?'<p><strong>Favorite movies:</strong> '+esc(profile.favorite_movies)+'</p>':'')+
    (canShowActivity&&profile.favorite_games?'<p><strong>Favorite games:</strong> '+esc(profile.favorite_games)+'</p>':'')+
    (canShowActivity&&profile.mood?'<p><strong>Profile mood:</strong> '+esc(profile.mood)+'</p>':'')+
    (canShowActivity&&listening?.show_followed_shows?'<p>Shares followed shows</p>':'')+
    (canShowActivity&&listening?.show_public_playlists?'<p>Shares public playlists</p>':'')+
    '<div id="memberActivity"><p class="social-muted">Loading public activity…</p></div></section>'+
   (own?'<section id="profileEditor" class="social-panel" hidden><span class="eyebrow">YOUR ACCOUNT</span><h2>Edit member profile</h2><form id="profileForm">'+
    '<label class="social-field">Display name<input name="display_name" maxlength="80" required value="'+esc(profile.display_name||'')+'"></label>'+
    '<label class="social-field">Username<input name="username" maxlength="30" value="'+esc(profile.username||'')+'" placeholder="Choose a unique username"></label>'+
    '<label class="social-field">Tagline<input name="tagline" maxlength="120" value="'+esc(profile.tagline||'')+'"></label>'+
    '<label class="social-field">Bio<textarea name="bio" maxlength="1000">'+esc(profile.bio||'')+'</textarea></label>'+
    '<label class="social-field">Avatar image URL<input name="avatar_url" type="url" value="'+esc(profile.avatar_url||'')+'"></label>'+
    '<label class="social-field">Cover image URL<input name="cover_url" type="url" value="'+esc(profile.cover_url||'')+'"></label>'+
    '<label class="social-field">Location<input name="location" maxlength="100" value="'+esc(profile.location||'')+'"></label>'+
    '<label class="social-field">Website URL<input name="website_url" type="url" value="'+esc(profile.website_url||'')+'"></label>'+
    '<label class="social-field">Interests<input name="interests" maxlength="300" value="'+esc(profile.interests||'')+'" placeholder="Podcasts, film, music…"></label>'+
    '<label class="social-field">Favorite music<input name="favorite_music" maxlength="160" value="'+esc(profile.favorite_music||'')+'"></label>'+
    '<label class="social-field">Favorite movies<input name="favorite_movies" maxlength="160" value="'+esc(profile.favorite_movies||'')+'"></label>'+
    '<label class="social-field">Favorite games<input name="favorite_games" maxlength="160" value="'+esc(profile.favorite_games||'')+'"></label>'+
    '<label class="social-field">Profile theme<select name="profile_theme">'+["cinematic","cyber","minimal","classic"].map(x=>'<option value="'+x+'" '+(profile.profile_theme===x?'selected':'')+'>'+x[0].toUpperCase()+x.slice(1)+'</option>').join('')+'</select></label>'+
    '<label class="social-field">Social links (URLs)<input name="social_instagram" type="url" value="'+esc(socialLinks.instagram||'')+'" placeholder="Instagram URL"></label>'+
    '<label class="social-field">YouTube URL<input name="social_youtube" type="url" value="'+esc(socialLinks.youtube||'')+'"></label>'+
    '<label class="social-field">TikTok URL<input name="social_tiktok" type="url" value="'+esc(socialLinks.tiktok||'')+'"></label>'+
    '<fieldset class="member-privacy"><legend>Privacy controls</legend>'+
     '<label class="social-check"><input type="checkbox" name="is_public" '+(profile.is_public?'checked':'')+'> Make my profile visible in the member directory</label>'+
     '<label class="social-check"><input type="checkbox" name="activity_public" '+(profile.activity_public?'checked':'')+'> Show my public listening activity</label>'+
     '<label class="social-check"><input type="checkbox" name="network_public" '+(profile.network_public?'checked':'')+'> Show my profile statistics and listening achievements</label>'+
     '<label class="social-check"><input type="checkbox" name="community_achievements_public" '+(profile.community_achievements_public?'checked':'')+'> Show my community achievements on my public profile</label>'+
     '<label class="social-check"><input type="checkbox" name="followers_public" '+(profile.followers_public?'checked':'')+'> Show my followers</label>'+
     '<label class="social-check"><input type="checkbox" name="following_public" '+(profile.following_public?'checked':'')+'> Show who I follow</label>'+
    '</fieldset>'+
    '<fieldset class="member-privacy"><legend>Listening preferences</legend>'+
     '<label class="social-check"><input type="checkbox" name="show_followed_shows" '+(listening?.show_followed_shows?'checked':'')+'> Show followed shows on my listening profile</label>'+
     '<label class="social-check"><input type="checkbox" name="show_public_playlists" '+(listening?.show_public_playlists?'checked':'')+'> Show my public playlists</label>'+
    '</fieldset>'+
    '<div class="social-actions"><button class="button button-red" type="submit">Save profile</button><button class="button button-outline" type="button" id="cancelProfile">Cancel</button></div><div id="profileSaveMessage" class="social-message"></div></form></section>':'');
  const activity=$("#memberActivity");
  if(canShowActivity){
   const {data:items,error:activityError}=await db.from("cr_podcast_activity_v5").select("id,activity_type,episode_id,payload,created_at").eq("user_id",target).eq("is_public",true).in("activity_type",["shared_episode","playlist_shared"]).order("created_at",{ascending:false}).limit(30);
   activity.innerHTML=activityError?'<div class="social-empty">Public activity is temporarily unavailable.</div>':(items||[]).map(x=>'<div class="social-row"><div><strong>'+(x.activity_type==="playlist_shared"?'Shared a playlist':'Shared an episode')+'</strong><p>'+esc(x.payload?.title||x.payload?.name||"CrowRules listening")+'</p><a href="'+(x.activity_type==="playlist_shared"?'playlist.html?id='+encodeURIComponent(x.payload?.playlist_id||""):'episode.html?id='+encodeURIComponent(x.episode_id||""))+'">Open ↗</a></div></div>').join("")||'<div class="social-empty">No public listening activity yet.</div>';
  }else activity.innerHTML='<div class="social-empty">This member has chosen not to share listening activity.</div>';
  $("#editProfile")?.addEventListener("click",()=>{$("#profileEditor").hidden=false;$("#profileEditor").scrollIntoView({behavior:"smooth",block:"start"})});
  $("#cancelProfile")?.addEventListener("click",()=>$("#profileEditor").hidden=true);
  $("#followMember")?.addEventListener("click",async()=>{if(!me){location.href="login.html";return}const btn=$("#followMember");btn.disabled=true;let result;if(followingMe)result=await db.from("community_follows").delete().eq("follower_id",me.id).eq("followed_id",target);else result=await db.from("community_follows").insert({follower_id:me.id,followed_id:target});btn.disabled=false;if(result.error){say($("#profileMessage"),result.error.message,"error");return}followingMe=!followingMe;btn.textContent=followingMe?"Following · Unfollow":"Follow member";say($("#profileMessage"),followingMe?"You are now following this member.":"You unfollowed this member.","success")});
  $("#blockMember")?.addEventListener("click",async()=>{if(!me)return;const btn=$("#blockMember");btn.disabled=true;let result;if(isBlocked)result=await db.from("podcast_member_blocks").delete().eq("blocker_user_id",me.id).eq("blocked_user_id",target);else result=await db.from("podcast_member_blocks").insert({blocker_user_id:me.id,blocked_user_id:target});btn.disabled=false;if(result.error){say($("#profileMessage"),result.error.message,"error");return}isBlocked=!isBlocked;btn.textContent=isBlocked?"Unblock member":"Block member";say($("#profileMessage"),isBlocked?"Member blocked. Their posts and comments are hidden from your community feed.":"Member unblocked.","success")});
  $("#profileForm")?.addEventListener("submit",async ev=>{
   ev.preventDefault();const form=ev.currentTarget,fd=new FormData(form),btn=form.querySelector('button[type="submit"]');btn.disabled=true;
   const textField=n=>String(fd.get(n)||"").trim();
   const links={...socialLinks};for(const key of ["instagram","youtube","tiktok"]){const value=textField("social_"+key);if(value)links[key]=value;else delete links[key]}
   const patch={
    display_name:textField("display_name"),username:(textField("username").toLowerCase()===String(profile.username||"").toLowerCase()?profile.username:(textField("username").toLowerCase()||null)),tagline:textField("tagline"),bio:textField("bio"),
    avatar_url:textField("avatar_url")||null,cover_url:textField("cover_url")||null,location:textField("location")||null,website_url:textField("website_url")||null,
    interests:textField("interests")||null,favorite_music:textField("favorite_music")||null,favorite_movies:textField("favorite_movies")||null,favorite_games:textField("favorite_games")||null,
    profile_theme:textField("profile_theme"),social_links:links,
    is_public:fd.get("is_public")==="on",activity_public:fd.get("activity_public")==="on",network_public:fd.get("network_public")==="on",community_achievements_public:fd.get("community_achievements_public")==="on",followers_public:fd.get("followers_public")==="on",following_public:fd.get("following_public")==="on",updated_at:new Date().toISOString()
   };
   if(patch.username&&patch.username!==profile.username&&!/^[a-z0-9_]{2,30}$/.test(patch.username)){btn.disabled=false;say($("#profileSaveMessage"),"A new username must be 2–30 characters using letters, numbers, or underscores. Your existing username can remain unchanged.","error");return}
   const saved=await db.from("podcast_member_profiles").upsert({user_id:me.id,...patch},{onConflict:"user_id"});
   if(saved.error){btn.disabled=false;say($("#profileSaveMessage"),saved.error.message,"error");return}
   const listeningSave=await db.from("podcast_member_listening_profiles").upsert({
    user_id:me.id,display_name:patch.display_name,bio:patch.bio||"",avatar_url:patch.avatar_url,is_public:patch.is_public,
    show_followed_shows:fd.get("show_followed_shows")==="on",show_public_playlists:fd.get("show_public_playlists")==="on",updated_at:new Date().toISOString()
   },{onConflict:"user_id"});
   if(listeningSave.error){btn.disabled=false;say($("#profileSaveMessage"),"Profile saved, but listening preferences could not be saved: "+listeningSave.error.message,"error");return}
   const legacy=await db.from("community_profiles").upsert({
    id:me.id,display_name:patch.display_name,username:patch.username,bio:patch.bio||"",avatar_url:patch.avatar_url,website:patch.website_url,location:patch.location,interests:(patch.interests||"").split(",").map(x=>x.trim()).filter(Boolean),is_public:patch.is_public
   },{onConflict:"id"});
   btn.disabled=false;
   if(legacy.error){say($("#profileSaveMessage"),"Your main profile was saved, but community directory details could not be synchronized: "+legacy.error.message,"error");return}
   say($("#profileSaveMessage"),"Profile and privacy settings saved.","success");
   setTimeout(()=>location.reload(),650);
  });
 } async function playlistPage(){
  const root=$("#playlistContent");if(!root||!db)return;
  const id=new URLSearchParams(location.search).get("id");if(!id){root.innerHTML='<div class="social-empty">Playlist link is missing.</div>';return}
  const {data:events}=await db.from("cr_podcast_activity_v5").select("user_id,activity_type,episode_id,payload,created_at").eq("is_public",true).in("activity_type",["playlist_shared","playlist_item_added"]).order("created_at",{ascending:true}).limit(500);
  const share=(events||[]).find(x=>x.activity_type==="playlist_shared"&&x.payload?.playlist_id===id);if(!share){root.innerHTML='<div class="social-empty">This playlist is private or no longer available.</div>';return}
  const items=(events||[]).filter(x=>x.activity_type==="playlist_item_added"&&x.payload?.playlist_id===id&&x.episode_id),ids=[...new Set(items.map(x=>x.episode_id))];
  const {data:episodes}=ids.length?await db.from("podcast_episodes").select("id,title,description,artwork_url,thumbnail_url,duration_seconds,podcast_id").in("id",ids).eq("status","published"):{data:[]};
  const map=new Map((episodes||[]).map(x=>[x.id,x]));const rows=items.map(x=>{const e=map.get(x.episode_id);return e?'<div class="social-row"><img class="social-avatar" src="'+esc(e.artwork_url||e.thumbnail_url||fallback)+'" alt=""><div><strong>'+esc(e.title)+'</strong><p>'+esc(e.description||"")+'</p><a href="episode.html?id='+encodeURIComponent(e.id)+'">Episode details ↗</a></div></div>':''}).join("")||'<div class="social-empty">This playlist is waiting for its first episode.</div>';
  root.innerHTML='<section class="social-panel"><span class="eyebrow">CROWRULES COMMUNITY PLAYLIST</span><h1>'+esc(share.payload?.name||"Shared playlist")+'</h1><p class="social-muted">Collaborative playlist shared by a CrowRules member.</p>'+rows+'<button class="button button-outline" id="copyPlaylist">Copy playlist link</button></section>';
  $("#copyPlaylist").onclick=()=>navigator.clipboard?.writeText(location.href);
 }
 function attachNotificationsNav(){const nav=$(".main-nav");if(!nav)return;const community=nav.querySelector('a[href="community.html"]');if(!nav.querySelector('a[href="groups.html"]')){const groups=document.createElement("a");groups.href="groups.html";groups.textContent="Groups & Events";if(community)community.after(groups);else nav.appendChild(groups)}if(!nav.querySelector('a[href="member.html"]')){const profile=document.createElement("a");profile.href="member.html";profile.textContent="My Profile";const community=nav.querySelector('a[href="community.html"]');if(community)community.after(profile);else nav.appendChild(profile)}if(!nav.querySelector('a[href="notifications.html"]')){const link=document.createElement("a");link.href="notifications.html";link.textContent="Notifications";const groups=nav.querySelector('a[href="groups.html"]');if(groups)groups.after(link);else nav.appendChild(link)}}
 function attachEpisodeShare(){const root=$("#episodeContent");if(!root)return;const obs=new MutationObserver(()=>{const actions=root.querySelector(".listen-actions");if(!actions||actions.querySelector("#socialShareEpisode"))return;const btn=document.createElement("button");btn.id="socialShareEpisode";btn.className="social-share-button";btn.textContent="↗ Share episode";actions.appendChild(btn);btn.addEventListener("click",async()=>{const me=await currentUser();if(!me){location.href="login.html";return}const id=new URLSearchParams(location.search).get("id");const {data:e}=await db.from("podcast_episodes").select("id,podcast_id,title").eq("id",id).maybeSingle();if(!e)return;const {error}=await db.from("cr_podcast_activity_v5").insert({user_id:me.id,activity_type:"shared_episode",podcast_id:e.podcast_id,episode_id:e.id,payload:{title:e.title,url:location.href},is_public:true});if(error){alert(error.message);return}if(navigator.share){try{await navigator.share({title:e.title,url:location.href})}catch{}}else await navigator.clipboard?.writeText(location.href);btn.textContent="✓ Shared"});});obs.observe(root,{childList:true,subtree:true})}
 function attachPlaylistSharing(){const root=$("#libraryContent");if(!root)return;const obs=new MutationObserver(()=>{const section=[...root.querySelectorAll(".library-section")].find(x=>x.textContent.includes("Playlists"));if(!section)return;section.querySelectorAll("[data-playlist-fill]").forEach(btn=>{if(btn.dataset.shareBound)return;btn.dataset.shareBound="1";const share=document.createElement("button");share.className="social-share-button";share.textContent="Share & collaborate";btn.parentElement.appendChild(share);share.addEventListener("click",async()=>{const me=await currentUser();if(!me){location.href="login.html";return}const id=btn.dataset.playlistFill;const {data:created}=await db.from("cr_podcast_activity_v5").select("payload").eq("user_id",me.id).eq("activity_type","playlist_created").eq("is_public",false).limit(100);const original=(created||[]).find(x=>x.payload?.playlist_id===id);if(!original){alert("This playlist is not synced to your account yet.");return}const {error}=await db.from("cr_podcast_activity_v5").insert({user_id:me.id,activity_type:"playlist_shared",payload:{playlist_id:id,name:original.payload?.name||"Shared playlist"},is_public:true});if(error){alert(error.message);return}const url=new URL("playlist.html?id="+encodeURIComponent(id),location.href).href;if(navigator.share){try{await navigator.share({title:original.payload?.name||"CrowRules playlist",url})}catch{}}else await navigator.clipboard?.writeText(url);share.textContent="✓ Shared"})})});obs.observe(root,{childList:true,subtree:true})}
 attachNotificationsNav();if($("#communityContent"))communityPage();if($("#memberContent"))profilePage();if($("#playlistContent"))playlistPage();attachEpisodeShare();attachPlaylistSharing();
})();