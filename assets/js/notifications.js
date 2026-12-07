import { supabase } from "./supabase-client.js";
const root=document.querySelector("[data-notification-list]");
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text??"");return el;};
async function init(){
 const session=await supabase.auth.getSession(),user=session.data.session?.user;
 if(!user){const p=make("p","cr-listener-empty","Sign in to view your private notifications.");const a=make("a","cr-button cr-button--primary","Sign in");a.href="login.html?next=notifications.html";root.replaceChildren(p,a);return;}
 const result=await supabase.from("cr_podcast_social_notifications_v5").select("id,actor_id,notification_type,title,body,reference_id,is_read,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(80);
 if(result.error){root.replaceChildren(make("p","cr-listener-empty","Notifications are temporarily unavailable."));return;}
 const rows=result.data||[],actorIds=[...new Set(rows.map(x=>x.actor_id).filter(Boolean))],actors=new Map();
 if(actorIds.length){const a=await supabase.from("cr_podcast_profiles_v5").select("user_id,handle,display_name,is_public").in("user_id",actorIds).eq("is_public",true);if(!a.error)for(const p of a.data||[])actors.set(p.user_id,p);}
 root.replaceChildren();
 if(!rows.length){root.append(make("p","cr-listener-empty","You are all caught up. New community notifications will appear here."));return;}
 for(const item of rows){const card=make("article","cr-notification");card.dataset.unread=String(!item.is_read);const copy=make("div");copy.append(make("h2","",item.title),make("p","",item.body||""));const actor=actors.get(item.actor_id);if(actor?.handle){const link=make("a","cr-text-link","@"+actor.handle);link.href="listener-profile.html?handle="+encodeURIComponent(actor.handle);copy.append(link);}copy.append(make("time","",new Date(item.created_at).toLocaleString()));card.append(copy);
 if(!item.is_read){const button=make("button","cr-button cr-button--quiet","Mark read");button.type="button";button.addEventListener("click",async()=>{button.disabled=true;const r=await supabase.from("cr_podcast_social_notifications_v5").update({is_read:true}).eq("id",item.id).eq("user_id",user.id);if(r.error){button.disabled=false;button.title=r.error.message;return;}card.dataset.unread="false";button.remove();});card.append(button);}root.append(card);}
}
init().catch(()=>root.replaceChildren(make("p","cr-listener-empty","Could not load notifications.")));
