(() => {
 const db=window.crSupabase,root=document.querySelector("#notificationsContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const linkFor=value=>{try{const u=new URL(value||"/podcasting/community.html",location.origin);if(u.origin!==location.origin)return "/podcasting/community.html";let path=u.pathname.startsWith("/podcasting/")?u.pathname:"/podcasting"+(u.pathname.startsWith("/")?u.pathname:"/"+u.pathname);if(path==="/podcasting/profile.html")path="/podcasting/member.html";return path+u.search+u.hash}catch{return "/podcasting/community.html"}};
 const labels={community_post:"New community post",community_comment:"Post comment",community_reaction:"Post reaction",member_follow:"New follower",moderation_update:"Moderation update"};
 const defaults={member_follows:true,comments:true,reactions:true,moderation_enabled:true};
 async function init(){
  if(!root||!db)return;
  const {data:{user}}=await db.auth.getUser();
  if(!user){root.innerHTML='<section class="social-panel"><h1>Notifications</h1><p>Log in to view your CrowRules community notifications and preferences.</p><a class="button button-red" href="login.html">Log in</a></section>';return}
  const nav=document.querySelector(".main-nav");const {data:isAdmin}=await db.rpc("crowrules_is_admin");
  if(isAdmin&&nav&&!nav.querySelector('a[href="moderation.html"]')){const a=document.createElement("a");a.href="moderation.html";a.textContent="Moderation";nav.appendChild(a)}
  root.innerHTML='<section class="social-panel"><div class="community-feed-head"><div><span class="eyebrow">YOUR COMMUNITY</span><h1>Notifications</h1><p class="social-muted">Replies, reactions, new followers, and moderation updates.</p></div><button class="button button-outline" id="markAllRead">Mark all read</button></div><div class="notification-preferences"><div><span class="eyebrow">YOUR SETTINGS</span><h2>Notification preferences</h2><p class="social-muted">Choose which community updates appear in your inbox.</p></div><form id="notificationPreferencesForm"><label><input type="checkbox" name="member_follows"> New followers and followed-member posts</label><label><input type="checkbox" name="comments"> Comments on your posts</label><label><input type="checkbox" name="reactions"> Likes and reactions</label><label><input type="checkbox" name="moderation_enabled"> Updates to reports you submitted</label><div class="notification-preferences-footer"><span class="social-muted">These settings control in-app notifications. Email and push delivery are not enabled here.</span><button class="button button-red" type="submit">Save preferences</button></div><p id="preferenceMessage" class="social-message" aria-live="polite"></p></form></div><div class="notification-list-head"><h2>Recent activity</h2><span class="social-muted" id="notificationSummary"></span></div><div id="notificationList"><div class="social-empty">Loading notifications…</div></div><p id="notificationMessage" class="social-message" aria-live="polite"></p></section>';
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
  async function load(){
   const {data,error}=await db.from("community_notifications").select("id,actor_id,kind,message,target_url,read_at,created_at").order("created_at",{ascending:false}).limit(100);
   if(error){list.innerHTML='<div class="social-empty">Notifications could not load: '+esc(error.message)+'</div>';return}
   const rows=data||[],unread=rows.filter(x=>!x.read_at).length;
   const badge=document.querySelector("#notificationUnread");if(badge){badge.textContent=unread?String(unread):"";badge.hidden=!unread}
   const mark=root.querySelector("#markAllRead");if(mark)mark.disabled=!unread;
   root.querySelector("#notificationSummary").textContent=unread?unread+" unread · "+rows.length+" recent":"All caught up · "+rows.length+" recent";
   if(!rows.length){list.innerHTML='<div class="social-empty">You are all caught up. New community activity will appear here.</div>';return}
   list.innerHTML=rows.map(n=>'<article class="notification-row '+(!n.read_at?'is-unread':'')+'"><div class="notification-dot" aria-hidden="true"></div><div class="notification-copy"><strong>'+esc(n.message||"CrowRules community update")+'</strong><p>'+esc(labels[n.kind]||n.kind||"Community update")+' · '+esc(when(n.created_at))+'</p><div class="notification-actions"><a href="'+esc(linkFor(n.target_url))+'">Open activity</a>'+(!n.read_at?'<button type="button" data-read="'+esc(n.id)+'">Mark read</button>':'<span class="social-muted">Read</span>')+'</div></div></article>').join("");
   list.querySelectorAll("[data-read]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const {error}=await db.from("community_notifications").update({read_at:new Date().toISOString()}).eq("id",btn.dataset.read);if(error){btn.disabled=false;message.textContent=error.message;return}await load()}));
  }
  root.querySelector("#markAllRead").addEventListener("click",async ev=>{const btn=ev.currentTarget;btn.disabled=true;const {error}=await db.from("community_notifications").update({read_at:new Date().toISOString()}).is("read_at",null);if(error){message.textContent=error.message;btn.disabled=false;return}await load()});
  await load();
  db.channel("crowrules-notifications-"+user.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"community_notifications",filter:"user_id=eq."+user.id},()=>load()).subscribe();
 }
 init();
})();