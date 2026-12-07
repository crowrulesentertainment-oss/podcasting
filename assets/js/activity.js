import { supabase } from "./supabase-client.js";
const root=document.querySelector("[data-activity-feed]"),status=document.querySelector("[data-activity-status]");
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text??"");return el;};
const prefsKey="cr-activity-feed-preferences-v1";
let prefs={episodes:true,circles:true,achievements:true,notifications:true},user=null,channel=null,items=[],refreshing=false;
try{prefs={...prefs,...JSON.parse(localStorage.getItem(prefsKey)||"{}")};}catch{}
const controls={episodes:document.querySelector("[data-pref-episodes]"),circles:document.querySelector("[data-pref-circles]"),achievements:document.querySelector("[data-pref-achievements]"),notifications:document.querySelector("[data-pref-notifications]")};
for(const [key,input] of Object.entries(controls)){if(input){input.checked=prefs[key]!==false;input.addEventListener("change",()=>{prefs[key]=input.checked;try{localStorage.setItem(prefsKey,JSON.stringify(prefs));}catch{}render();});}}
function say(message){status.textContent=message||"";}
function addItem(kind,title,body,date,href,label,icon,extra={}){items.push({kind,title,body,date:date?new Date(date):new Date(0),href,label,icon,...extra});}
function safeDate(value){const d=new Date(value);return Number.isFinite(d.getTime())?d:null;}
function render(){const visible=items.filter(x=>prefs[x.kind]!==false).sort((a,b)=>b.date-a.date).slice(0,80);root.replaceChildren();if(!visible.length){root.append(make("p","cr-activity-empty","Your feed is quiet right now. Follow a podcast, join a circle, or explore the directory to bring your network to life."));return;}
 for(const item of visible){const card=make("article","cr-activity-item");card.append(make("span","cr-activity-item__icon",item.icon||"✦"));const body=make("div","cr-activity-item__body");body.append(make("p","cr-activity-item__kind",item.kind),make("h2","",item.title),make("p","",item.body||""));if(item.date.getTime()>0){const time=make("time","",item.date.toLocaleString());time.dateTime=item.date.toISOString();body.append(time);}if(item.href){const actions=make("div","cr-activity-item__actions");const link=make("a","cr-button cr-button--secondary",item.label||"Open");link.href=item.href;actions.append(link);body.append(actions);}card.append(body);root.append(card);}
}
async function refresh(){
 if(refreshing)return;refreshing=true;say("Updating your activity…");items=[];
 try{
 const [showFollows,memberFollows,circleMemberships,notifications]=await Promise.all([
  supabase.from("cr_podcast_follows_65").select("podcast_id,created_at").eq("follower_id",user.id).order("created_at",{ascending:false}),
  supabase.from("cr_podcast_user_follows_v5").select("followed_id,created_at").eq("follower_id",user.id).limit(100),
  supabase.from("podcast_community_circle_members").select("circle_id").eq("member_id",user.id),
  supabase.from("cr_podcast_social_notifications_v5").select("id,actor_id,notification_type,title,body,reference_id,is_read,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(30)
 ]);
 for(const r of [showFollows,memberFollows,circleMemberships,notifications])if(r.error)throw r.error;
 const showIds=[...new Set((showFollows.data||[]).map(x=>x.podcast_id).filter(Boolean))];
 const followedIds=[...new Set((memberFollows.data||[]).map(x=>x.followed_id).filter(Boolean))];
 const circleIds=[...new Set((circleMemberships.data||[]).map(x=>x.circle_id).filter(Boolean))];
 if(showIds.length){const eps=await supabase.from("podcast_public_episodes").select("id,podcast_id,title,description,published_at,status").in("podcast_id",showIds).eq("status","published").not("published_at","is",null).order("published_at",{ascending:false}).limit(35);if(eps.error)throw eps.error;const shows=await supabase.from("podcasts").select("id,title").in("id",showIds).eq("status","published");const showMap=new Map((shows.data||[]).map(s=>[s.id,s.title]));for(const ep of eps.data||[])addItem("episodes","New episode: "+ep.title,"A new episode is available from "+(showMap.get(ep.podcast_id)||"a show you follow")+".",ep.published_at,"episode.html?id="+encodeURIComponent(ep.id),"Listen now","♫");}
 if(circleIds.length){const [posts,events]=await Promise.all([
  supabase.from("podcast_community_circle_posts").select("id,circle_id,author_id,body,post_type,created_at,is_pinned").in("circle_id",circleIds).is("deleted_at",null).order("created_at",{ascending:false}).limit(35),
  supabase.from("podcast_community_circle_events").select("id,circle_id,title,description,event_type,starts_at,status").in("circle_id",circleIds).eq("status","scheduled").gt("starts_at",new Date().toISOString()).order("starts_at",{ascending:true}).limit(20)
 ]);if(posts.error)throw posts.error;if(events.error)throw events.error;
 const ids=[...new Set([...(posts.data||[]).map(x=>x.circle_id),...(events.data||[]).map(x=>x.circle_id)])];let circleNames=new Map();if(ids.length){const c=await supabase.from("podcast_community_circles").select("id,name,branch_key").in("id",ids).eq("branch_key","podcasting");if(!c.error)circleNames=new Map((c.data||[]).map(x=>[x.id,x.name]));}
 for(const post of posts.data||[]){const circle=circleNames.get(post.circle_id);if(!circle)continue;addItem("circles","New "+String(post.post_type||"discussion").replaceAll("_"," ")+" in "+circle,String(post.body||"").slice(0,240),post.created_at,"circle.html?id="+encodeURIComponent(post.circle_id),"Join conversation","◉");}
 for(const event of events.data||[]){const circle=circleNames.get(event.circle_id);if(!circle)continue;addItem("circles","Upcoming event: "+event.title,"A "+String(event.event_type||"community").replaceAll("_"," ")+" event in "+circle+".",event.starts_at,"circle.html?id="+encodeURIComponent(event.circle_id),"View event","◷");}
 }
 if(followedIds.length){const earned=await supabase.from("cr_podcast_user_achievements_v5").select("user_id,achievement_id,earned_at,cr_podcast_achievements_v5(name,description,icon)").in("user_id",followedIds).order("earned_at",{ascending:false}).limit(30);if(!earned.error){const profiles=await supabase.from("cr_podcast_profiles_v5").select("user_id,handle,display_name,is_public").in("user_id",followedIds).eq("is_public",true);const profileMap=new Map((profiles.data||[]).map(p=>[p.user_id,p]));for(const award of earned.data||[]){const person=profileMap.get(award.user_id);const badge=award.cr_podcast_achievements_v5;if(!person||!badge)continue;addItem("achievements",(person.display_name||("@"+person.handle))+" earned "+badge.name,badge.description||"A new CrowRules achievement.",award.earned_at,person.handle?"listener-profile.html?handle="+encodeURIComponent(person.handle):"community.html","View member","✦");}}}
 for(const n of notifications.data||[])addItem("notifications",n.title,n.body||"A new update from your CrowRules network.",n.created_at,"notifications.html","Open notifications","●",{unread:!n.is_read});
 render();say(items.length+" network updates · refreshed "+new Date().toLocaleTimeString());
 }catch(error){say(error?.message||"The activity feed could not be refreshed.");if(!items.length)root.replaceChildren(make("p","cr-activity-empty","Your feed is temporarily unavailable. Try refreshing in a moment."));}
 finally{refreshing=false;}
}
async function init(){const session=await supabase.auth.getSession();user=session.data.session?.user||null;if(!user){root.replaceChildren(make("p","cr-activity-empty","Sign in to see your personalized activity feed."));const a=make("a","cr-button cr-button--primary","Sign in");a.href="login.html?next=activity.html";root.append(a);say("");return;}
 await refresh();
 channel=supabase.channel("cr-activity-"+user.id)
 .on("postgres_changes",{event:"INSERT",schema:"public",table:"cr_podcast_social_notifications_v5",filter:"user_id=eq."+user.id},()=>refresh())
 .on("postgres_changes",{event:"INSERT",schema:"public",table:"podcast_community_circle_posts"},()=>refresh())
 .on("postgres_changes",{event:"INSERT",schema:"public",table:"podcast_community_circle_events"},()=>refresh())
 .subscribe((state)=>{if(state==="CHANNEL_ERROR"||state==="TIMED_OUT")say("Live updates disconnected. Use Refresh feed to check for new activity.");});
}
document.querySelector("[data-refresh]")?.addEventListener("click",()=>refresh());
window.addEventListener("pagehide",()=>{if(channel)supabase.removeChannel(channel);});
init().catch(error=>{say(error?.message||"Could not start activity feed.");root.replaceChildren(make("p","cr-activity-empty","Could not load your activity feed."));});
