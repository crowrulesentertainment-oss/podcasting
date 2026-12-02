(() => {
 const db=window.crSupabase,root=document.querySelector("#notificationsContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const linkFor=value=>{try{const u=new URL(value||"/podcasting/community.html",location.origin);if(u.origin!==location.origin)return "/podcasting/community.html";let path=u.pathname.startsWith("/podcasting/")?u.pathname:"/podcasting"+(u.pathname.startsWith("/")?u.pathname:"/"+u.pathname);if(path==="/podcasting/profile.html")path="/podcasting/member.html";return path+u.search+u.hash}catch{return "/podcasting/community.html"}};
 const labels={community_post:"New community post",community_comment:"Post comment",community_reaction:"Post reaction",member_follow:"New follower",moderation_update:"Community safety update",direct_message:"Private message",direct_message_request:"Message request",direct_message_request_status:"Message request update",group_event_created:"New event in your group",event_rsvp_updated:"Event RSVP update",group_announcement:"Group announcement",group_discussion_reply:"Group discussion reply"};
 const defaults={member_follows:true,comments:true,reactions:true,moderation_enabled:true,announcements_enabled:true};
 async function init(){
  if(!root||!db)return;
  const {data:{user}}=await db.auth.getUser();
  if(!user){root.innerHTML='<section class="social-panel"><h1>Notifications</h1><p>Log in to view your CrowRules community notifications and preferences.</p><a class="button button-red" href="login.html">Log in</a></section>';return}
  const nav=document.querySelector(".main-nav");const {data:isAdmin}=await db.rpc("crowrules_is_admin");
  if(isAdmin&&nav&&!nav.querySelector('a[href="moderation.html"]')){const a=document.createElement("a");a.href="moderation.html";a.textContent="Moderation";nav.appendChild(a)}
  root.innerHTML='<section class="social-panel"><div class="community-feed-head"><div><span class="eyebrow">YOUR COMMUNITY</span><h1>Notifications</h1><p class="social-muted">Group announcements, discussion replies, reactions, new followers, and moderation updates.</p></div><button class="button button-outline" id="markAllRead">Mark all read</button></div><div class="notification-preferences"><div><span class="eyebrow">YOUR SETTINGS</span><h2>Notification preferences</h2><p class="social-muted">Choose which community, group, and private-message updates appear in your inbox.</p></div><form id="notificationPreferencesForm"><label><input type="checkbox" name="member_follows"> New followers and followed-member posts</label><label><input type="checkbox" name="comments"> Comments on your posts</label><label><input type="checkbox" name="reactions"> Likes and reactions</label><label><input type="checkbox" name="moderation_enabled"> Community report decisions and appeal updates</label><label><input type="checkbox" name="announcements_enabled"> Announcements from groups you belong to</label><div class="notification-preferences-footer"><span class="social-muted">These settings control in-app notifications. Email and push delivery are not enabled here.</span><button class="button button-red" type="submit">Save preferences</button></div><p id="preferenceMessage" class="social-message" aria-live="polite"></p></form><form id="directMessagePreferencesForm" class="direct-message-preferences"><h3>Private message alerts</h3><label><input type="checkbox" name="message_alerts"> New messages in accepted conversations</label><label><input type="checkbox" name="request_alerts"> New message requests and request decisions</label><div class="notification-preferences-footer"><span class="social-muted">Private message preferences are saved separately.</span><button class="button button-outline" type="submit">Save message settings</button></div><p id="directPreferenceMessage" class="social-message" aria-live="polite"></p></form></div><div class="notification-list-head"><h2>Recent activity</h2><span class="social-muted" id="notificationSummary"></span></div><div id="notificationList"><div class="social-empty">Loading notifications…</div></div><p id="notificationMessage" class="social-message" aria-live="polite"></p></section>';
  const list=root.querySelector("#notificationList"),message=root.querySelector("#notificationMessage"),prefForm=root.querySelector("#notificationPreferencesForm"),prefMessage=root.querySelector("#preferenceMessage");
  const {data:stored,error:prefError}=await db.from("podcast_notification_preferences").select("member_follows,comments,reactions,moderation_enabled").eq("user_id",user.id).maybeSingle();
  const prefs={...defaults,...(stored||{})};
  Object.keys(defaults).forEach(k=>{prefForm.elements[k].checked=!!prefs[k]});
  if(prefError)prefMessage.textContent="Preferences could not be loaded: "+prefError.message;
  prefForm.addEventListener("submit",async ev=>{
   ev.preventDefault();const btn=prefForm.querySelector('button[type="submit"]');btn.disabled=true;
   const values={user_id:user.id,updated_at:new Date().toISOString()};
   Object.keys(defaults).forEach(k=>values[k]=prefForm.elements[k].checked);
   const {error}=await db.from("podcast_notification_preferences").upsert(values,{onConflict:"user_id"});
   btn.disabled=false;
   if(error){prefMessage.className="social-message social-error";prefMessage.textContent="Could not save preferences: "+error.message;return}
   prefMessage.className="social-message social-success";prefMessage.textContent="Your notification preferences have been saved.";
  });
  const directForm=root.querySelector("#directMessagePreferencesForm"),directMessage=root.querySelector("#directPreferenceMessage");
  const {data:directStored,error:directPrefError}=await db.from("podcast_direct_message_preferences").select("message_alerts,request_alerts").eq("user_id",user.id).maybeSingle();
  const directDefaults={message_alerts:true,request_alerts:true};
  Object.keys(directDefaults).forEach(k=>{directForm.elements[k].checked=directStored?.[k]??true});
  if(directPrefError)directMessage.textContent="Private message settings could not be loaded: "+directPrefError.message;
  directForm.addEventListener("submit",async ev=>{
   ev.preventDefault();const btn=directForm.querySelector('button[type="submit"]');btn.disabled=true;
   const values={user_id:user.id,updated_at:new Date().toISOString()};
   Object.keys(directDefaults).forEach(k=>values[k]=directForm.elements[k].checked);
   const {error}=await db.from("podcast_direct_message_preferences").upsert(values,{onConflict:"user_id"});
   btn.disabled=false;directMessage.className="social-message "+(error?"social-error":"social-success");
   directMessage.textContent=error?"Could not save private message settings: "+error.message:"Private message settings saved.";
  });
  async function load(){
   const [communityResult,directResult]=await Promise.all([
    db.from("community_notifications").select("id,actor_id,kind,message,target_url,read_at,created_at").order("created_at",{ascending:false}).limit(100),
    db.from("crowrules_notifications").select("id,type,title,body,action_url,is_read,read_at,created_at").order("created_at",{ascending:false}).limit(100)
   ]);
   if(communityResult.error&&directResult.error){list.innerHTML='<div class="social-empty">Notifications could not load: '+esc(communityResult.error.message)+'</div>';return}
   const rows=[
    ...(communityResult.data||[]).map(n=>({...n,source:"community",unread:!n.read_at,display:n.message||"CrowRules community update",target:n.target_url,kindLabel:labels[n.kind]||n.kind||"Community update"})),
    ...(directResult.data||[]).map(n=>({...n,source:"direct",unread:!n.is_read,display:[n.title,n.body].filter(Boolean).join(" — "),target:n.action_url,kindLabel:labels[n.type]||n.type||"Private message"}))
   ].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).slice(0,150);
   const unread=rows.filter(x=>x.unread).length;
   const mark=root.querySelector("#markAllRead");if(mark)mark.disabled=!unread;
   root.querySelector("#notificationSummary").textContent=unread?unread+" unread · "+rows.length+" recent": "All caught up · "+rows.length+" recent";
   if(!rows.length){list.innerHTML='<div class="social-empty">You are all caught up. New community activity and private messages will appear here.</div>';return}
   list.innerHTML=rows.map(n=>'<article class="notification-row '+(n.unread?'is-unread':'')+'"><div class="notification-dot" aria-hidden="true"></div><div class="notification-copy"><strong>'+esc(n.display)+'</strong><p>'+esc(n.kindLabel)+' · '+esc(when(n.created_at))+'</p><div class="notification-actions"><a href="'+esc(linkFor(n.target))+'">Open activity</a>'+(n.unread?'<button type="button" data-read="'+esc(n.id)+'" data-source="'+n.source+'">Mark read</button>':'<span class="social-muted">Read</span>')+'</div></div></article>').join("");
   list.querySelectorAll("[data-read]").forEach(btn=>btn.addEventListener("click",async()=>{
    btn.disabled=true;const now=new Date().toISOString();
    const result=btn.dataset.source==="direct"
     ?await db.from("crowrules_notifications").update({is_read:true,read_at:now}).eq("id",btn.dataset.read)
     :await db.from("community_notifications").update({read_at:now}).eq("id",btn.dataset.read);
    if(result.error){btn.disabled=false;message.textContent=result.error.message;return}await load();
   }));
  }
  root.querySelector("#markAllRead").addEventListener("click",async ev=>{const btn=ev.currentTarget;btn.disabled=true;const now=new Date().toISOString();const [a,b]=await Promise.all([db.from("community_notifications").update({read_at:now}).is("read_at",null),db.from("crowrules_notifications").update({is_read:true,read_at:now}).eq("user_id",user.id).eq("is_read",false)]);if(a.error||b.error){message.textContent=a.error?.message||b.error?.message;btn.disabled=false;return}await load()});
  await load();
  db.channel("crowrules-notifications-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"community_notifications",filter:"user_id=eq."+user.id},()=>load()).on("postgres_changes",{event:"INSERT",schema:"public",table:"crowrules_notifications",filter:"user_id=eq."+user.id},()=>load()).subscribe();
 }
 init();
})();