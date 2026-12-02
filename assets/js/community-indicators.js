(() => {
 const db=window.crSupabase;
 if(!db)return;
 const nav=document.querySelector(".main-nav");
 if(!nav)return;
 const paths=[
  ["community.html","Community"],
  ["member.html","My Profile"],
  ["messages.html","Messages"],
  ["notifications.html","Notifications"],
  ["safety.html","Safety"]
 ];
 const links=new Map();
 for(const [href,label] of paths){
  let a=nav.querySelector('a[href="'+href+'"]');
  if(!a){a=document.createElement("a");a.href=href;a.textContent=label;nav.appendChild(a)}
  a.dataset.communityNav=href;
  links.set(href,a);
 }
 function badge(href,id,label){
  const a=links.get(href);if(!a)return null;
  let el=a.querySelector("[data-community-count]")||(href==="notifications.html"?a.querySelector("#notificationUnread"):null);
  if(!el){el=document.createElement("span");el.className="community-nav-count";el.setAttribute("aria-hidden","true");a.append(" ",el)}
  el.dataset.communityCount=id;
  el.id=id;
  a.setAttribute("aria-label",label);
  return el;
 }
 const messageBadge=badge("messages.html","communityMessageUnread","Messages");
 const notificationBadge=badge("notifications.html","communityNotificationUnread","Notifications");
 let userId=null,channel=null,retryTimer=null,retry=0,refreshing=false;
 const paint=(el,count)=>{if(!el)return;el.textContent=count>99?"99+":String(count);el.hidden=!count;};
 async function refresh(){
  if(!userId||refreshing)return;
  refreshing=true;
  try{
   const [community,direct,conversations]=await Promise.all([
    db.from("community_notifications").select("id",{count:"exact",head:true}).eq("user_id",userId).is("read_at",null),
    db.from("crowrules_notifications").select("id",{count:"exact",head:true}).eq("user_id",userId).eq("is_read",false),
    db.from("podcast_direct_conversations").select("id,status,initiated_by").or("participant_low.eq."+userId+",participant_high.eq."+userId).limit(200)
   ]);
   const unreadNotifications=(community.count||0)+(direct.count||0);
   paint(notificationBadge,unreadNotifications);
   let unreadMessages=0,requests=0;
   if(!conversations.error&&conversations.data?.length){
    const ids=conversations.data.map(c=>c.id);
    requests=conversations.data.filter(c=>c.status==="pending"&&c.initiated_by!==userId).length;
    const result=await db.from("podcast_direct_messages").select("id",{count:"exact",head:true}).in("conversation_id",ids).neq("sender_id",userId).is("read_at",null);
    unreadMessages=result.count||0;
   }
   paint(messageBadge,unreadMessages+requests);
   if(messageBadge)messageBadge.parentElement.setAttribute("aria-label",(unreadMessages+requests? "Messages, "+(unreadMessages+requests)+" unread or pending":"Messages"));
   if(notificationBadge)notificationBadge.parentElement.setAttribute("aria-label",unreadNotifications?"Notifications, "+unreadNotifications+" unread":"Notifications");
   if(messageBadge)messageBadge.title=(unreadMessages?unreadMessages+" unread messages":"No unread messages")+(requests?", "+requests+" message requests":"");
   if(notificationBadge)notificationBadge.title=unreadNotifications?unreadNotifications+" unread notifications":"No unread notifications";
  }catch(error){console.info("Community navigation counts temporarily unavailable.",error)}
  finally{refreshing=false}
 }
 async function connect(){
  if(channel){const old=channel;channel=null;await db.removeChannel(old)}
  if(!userId)return;
  const {data}=await db.auth.getSession();
  if(data?.session?.access_token)await db.realtime.setAuth(data.session.access_token);
  channel=db.channel("community-nav-counts:"+userId)
   .on("postgres_changes",{event:"*",schema:"public",table:"community_notifications",filter:"user_id=eq."+userId},refresh)
   .on("postgres_changes",{event:"*",schema:"public",table:"crowrules_notifications",filter:"user_id=eq."+userId},refresh)
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_direct_messages"},refresh)
   .on("postgres_changes",{event:"*",schema:"public",table:"podcast_direct_conversations"},refresh)
   .subscribe(status=>{
    if(status==="SUBSCRIBED")retry=0;
    else if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status)&&!retryTimer){
     const delay=Math.min(30000,1500*Math.pow(2,Math.min(retry++,4)));
     retryTimer=setTimeout(()=>{retryTimer=null;connect()},delay);
    }
   });
 }
 async function init(){
  const {data,error}=await db.auth.getUser();
  if(error||!data?.user){paint(messageBadge,0);paint(notificationBadge,0);return}
  userId=data.user.id;
  await refresh();
  await connect();
 }
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh()});
 window.addEventListener("focus",refresh);
 init();
})();