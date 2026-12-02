(() => {
 const db=window.crSupabase,root=document.querySelector("#notificationsContent");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=s=>{const d=new Date(s);return isNaN(d)?"":d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};
 const linkFor=value=>{try{const u=new URL(value||"/podcasting/community.html",location.origin);if(u.origin!==location.origin)return "/podcasting/community.html";let path=u.pathname.startsWith("/podcasting/")?u.pathname:"/podcasting"+(u.pathname.startsWith("/")?u.pathname:"/"+u.pathname);if(path==="/podcasting/profile.html")path="/podcasting/member.html";return path+u.search+u.hash}catch{return "/podcasting/community.html"}};
 async function init(){
  if(!root||!db)return;
  const {data:{user}}=await db.auth.getUser();
  if(!user){root.innerHTML='<section class="social-panel"><h1>Notifications</h1><p>Log in to view your CrowRules community notifications.</p><a class="button button-red" href="login.html">Log in</a></section>';return}
  const nav=document.querySelector(".main-nav");const {data:isAdmin}=await db.rpc("crowrules_is_admin");if(isAdmin&&nav&&!nav.querySelector('a[href="moderation.html"]')){const adminLink=document.createElement("a");adminLink.href="moderation.html";adminLink.textContent="Moderation";nav.appendChild(adminLink)}
  root.innerHTML='<section class="social-panel"><div class="community-feed-head"><div><span class="eyebrow">YOUR COMMUNITY</span><h1>Notifications</h1><p class="social-muted">Follows, comments, reactions, and live production updates from your Creator Workspaces.</p></div><button class="button button-outline" id="markAllRead">Mark all read</button></div><div id="notificationList"><div class="social-empty">Loading notifications…</div></div><p id="notificationMessage" class="social-message" aria-live="polite"></p></section>';
  const list=document.querySelector("#notificationList"),message=document.querySelector("#notificationMessage");
  async function load(){
   const {data,error}=await db.from("community_notifications").select("id,actor_id,kind,message,target_url,read_at,created_at").order("created_at",{ascending:false}).limit(100);
   if(error){list.innerHTML='<div class="social-empty">Notifications could not load: '+esc(error.message)+'</div>';return}
   const rows=data||[],unread=rows.filter(x=>!x.read_at).length;
   const unreadBadge=document.querySelector("#notificationUnread");
   if(unreadBadge){unreadBadge.textContent=unread?String(unread):"";unreadBadge.hidden=!unread}
   const markAll=document.querySelector("#markAllRead");if(markAll)markAll.disabled=!unread;
   if(!rows.length){list.innerHTML='<div class="social-empty">You are all caught up. New community activity will appear here.</div>';return}
   list.innerHTML=rows.map(n=>'<article class="notification-row '+(!n.read_at?'is-unread':'')+'"><div class="notification-dot" aria-hidden="true"></div><div class="notification-copy"><strong>'+esc(n.message||"CrowRules community update")+'</strong><p>'+esc(n.kind||"Community update")+' · '+esc(when(n.created_at))+'</p><div class="notification-actions"><a href="'+esc(linkFor(n.target_url))+'">Open activity</a>'+(!n.read_at?'<button type="button" data-read="'+esc(n.id)+'">Mark read</button>':'<span class="social-muted">Read</span>')+'</div></div></article>').join("");
   list.querySelectorAll("[data-read]").forEach(btn=>btn.addEventListener("click",async()=>{btn.disabled=true;const {error}=await db.from("community_notifications").update({read_at:new Date().toISOString()}).eq("id",btn.dataset.read);if(error){btn.disabled=false;message.textContent=error.message;return}await load()}));
  }
  document.querySelector("#markAllRead").addEventListener("click",async ev=>{const btn=ev.currentTarget;btn.disabled=true;const {error}=await db.from("community_notifications").update({read_at:new Date().toISOString()}).is("read_at",null);if(error){message.textContent=error.message;btn.disabled=false;return}await load()});
  await load();
  db.channel("crowrules-notifications-"+user.id)
   .on("postgres_changes",{event:"INSERT",schema:"public",table:"community_notifications",filter:"user_id=eq."+user.id},()=>load())
   .subscribe();
 }
 init();
})();