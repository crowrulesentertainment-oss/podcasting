import { sb } from "./client.js";
(() => {
"use strict";
const $=s=>document.querySelector(s), esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const logo="https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png";
let user=null,profiles=[],following=[],activity=[],notifications=[],catalog=[],search="",sort="recommended",loading=false,loadAgain=false;
const status=m=>$("#cr-community-status").textContent=m;
const date=d=>d?new Date(d).toLocaleDateString(undefined,{month:"short",day:"numeric"}):"";
const name=p=>p.display_name||p.username||"CrowRules Member";
const handle=p=>p.username?"@"+p.username:"CrowRules member";
const tags=p=>String(p.interests||"").split(/[,;|]/).map(x=>x.trim()).filter(Boolean).slice(0,3);
const followed=id=>following.some(x=>x.followed_user_id===id);
async function load(authUser,hasAuth=false){
 if(loading){loadAgain=true;return}
 loading=true;
 try{
 if(hasAuth){user=authUser||null}else{const {data,error}=await sb.auth.getUser();if(error)console.warn("[Community] Auth lookup:",error.message);user=data?.user||null;}
 status("Loading community members and updates…");
 const [pr,fl,ac,nt,ep]=await Promise.all([
  sb.from("podcast_member_profiles").select("user_id,display_name,username,bio,avatar_url,badge,is_public,activity_public,network_public,followers_public,following_public,interests,created_at").eq("is_public",true).eq("network_public",true).limit(250),
  user?sb.from("podcast_member_follows").select("follower_user_id,followed_user_id").eq("follower_user_id",user.id):Promise.resolve({data:[],error:null}),
  user?sb.from("podcast_community_activity").select("id,user_id,activity_type,episode_id,playlist_id,message,created_at,podcast_episodes(id,title,slug,artwork_url,thumbnail_url,podcasts(title,artwork_url)),podcast_playlists(id,name)").eq("is_public",true).order("created_at",{ascending:false}).limit(60):Promise.resolve({data:[],error:null}),
  user?sb.from("community_notifications").select("id,actor_id,kind,message,target_url,read_at,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(30):Promise.resolve({data:[],error:null}),
  sb.from("podcast_episodes").select("id,title,slug,artwork_url,thumbnail_url,podcasts(title)").eq("status","published").eq("is_active",true).order("published_at",{ascending:false}).limit(100)
 ]);
 for(const [n,r] of Object.entries({profiles:pr,following:fl,activity:ac,notifications:nt,catalog:ep}))if(r.error)console.warn("[Community] "+n,r.error.message);
 profiles=pr.data||[];following=fl.data||[];activity=ac.data||[];notifications=nt.data||[];catalog=ep.data||[];
 render();status(user?"Community ready · Your follows and notifications are synced.":"Browse public member profiles. Sign in to follow members and see your community updates.");
 }catch(error){console.error("[Community] Loading failed:",error);status("The community could not finish loading. Please refresh the page. "+(error?.message||""));$("#cr-community-directory").innerHTML='<div class="cr-community-empty">We could not load member profiles right now. Please refresh to try again.</div>';}
 finally{loading=false;if(loadAgain){loadAgain=false;queueMicrotask(()=>load());}}
}
function score(p){
 const followedIds=new Set(following.map(x=>x.followed_user_id)), mine=profiles.find(x=>x.user_id===user?.id);
 const mineTags=new Set(tags(mine||{}).map(x=>x.toLowerCase()));
 return tags(p).filter(t=>mineTags.has(t.toLowerCase())).length*5+(followedIds.has(p.user_id)?-100:0)+(p.badge&&p.badge!=="CROW MEMBER"?1:0);
}
function render(){
 const visible=profiles.filter(p=>p.user_id!==user?.id&&[name(p),handle(p),p.bio||"",p.interests||""].join(" ").toLowerCase().includes(search));
 visible.sort((a,b)=>sort==="newest"?new Date(b.created_at)-new Date(a.created_at):sort==="name"?name(a).localeCompare(name(b)):score(b)-score(a));
 $("#cr-community-member-count").textContent=profiles.length;$("#cr-community-following-count").textContent=following.length;$("#cr-community-directory-count").textContent=visible.length+" members";
 $("#cr-community-directory").innerHTML=visible.length?visible.map(p=>'<article class="cr-member-card"><div class="cr-member-top">'+(p.avatar_url?'<img class="cr-member-avatar" src="'+esc(p.avatar_url)+'" alt="">':'<div class="cr-member-avatar cr-member-avatar-fallback">'+esc(name(p).slice(0,1).toUpperCase())+'</div>')+'<div><h3>'+esc(name(p))+'</h3><span class="handle">'+esc(handle(p))+'</span></div></div>'+(p.bio?'<p>'+esc(p.bio.slice(0,150))+'</p>':'')+'<div class="cr-member-tags">'+tags(p).map(t=>'<span>'+esc(t)+'</span>').join("")+'</div><button type="button" class="'+(followed(p.user_id)?"following":"")+'" data-follow="'+esc(p.user_id)+'">'+(followed(p.user_id)?"Following · Unfollow":"＋ Follow member")+'</button></article>').join(""):'<div class="cr-community-empty">No public member profiles match this search. Try another name or interest.</div>';
 const recs=[...visible].sort((a,b)=>score(b)-score(a)).slice(0,5);
 $("#cr-community-recommendations").innerHTML=recs.length?recs.map(p=>'<div class="cr-community-mini">'+(p.avatar_url?'<img src="'+esc(p.avatar_url)+'" alt="">':'<div class="mini-avatar"></div>')+'<div><strong>'+esc(name(p))+'</strong><small>'+esc(handle(p))+'</small></div><button data-follow="'+esc(p.user_id)+'">'+(followed(p.user_id)?"✓":"Follow")+'</button></div>').join(""):'<div class="cr-community-empty">Create a public profile and follow members to get personalized suggestions.</div>';
 $("#cr-community-feed-items").innerHTML=activity.length?activity.map(a=>{const p=profiles.find(x=>x.user_id===a.user_id)||{display_name:"CrowRules member"},e=a.podcast_episodes;return '<article class="cr-activity-card">'+(e?(e.artwork_url||e.thumbnail_url||e.podcasts?.artwork_url?'<img src="'+esc(e.artwork_url||e.thumbnail_url||e.podcasts?.artwork_url)+'" alt="">':'<img src="'+logo+'" alt="">'):'<img src="'+logo+'" alt="">')+'<div><strong>'+esc(name(p))+' shared a listening recommendation</strong><p>'+esc(a.message||"Recommended an episode")+'</p>'+(e?'<a href="./episode.html?slug='+encodeURIComponent(e.slug||e.id)+'">'+esc(e.title)+'</a>':'')+'<small> · '+esc(date(a.created_at))+'</small></div></article>'}).join(""):'<div class="cr-community-empty">No public activity yet. Members control what they share; private listening activity never appears here.</div>';
 $("#cr-community-notifications").innerHTML=notifications.length?notifications.map(n=>'<div class="cr-community-notice '+(!n.read_at?"unread":"")+'">'+esc(n.message)+'<small>'+esc(date(n.created_at))+'</small></div>').join(""):'<div class="cr-community-empty">You are all caught up.</div>';
 $("#cr-community-episode").innerHTML='<option value="">Choose an episode…</option>'+catalog.map(e=>'<option value="'+esc(e.id)+'">'+esc(e.title)+'</option>').join("");
 $("#cr-community-share-open").disabled=!user;
}
async function toggleFollow(id){
 if(!user){status("Sign in to follow community members.");return}
 const existing=following.find(x=>x.followed_user_id===id);
 const result=existing?await sb.from("podcast_member_follows").delete().eq("follower_user_id",user.id).eq("followed_user_id",id):await sb.from("podcast_member_follows").insert({follower_user_id:user.id,followed_user_id:id});
 if(result.error){status("Could not update follow: "+result.error.message);return}
 await load();
}
async function publish(){
 if(!user){status("Sign in to share a recommendation.");return}
 const id=$("#cr-community-episode").value;if(!id){status("Choose an episode first.");return}
 if(!$("#cr-community-public").checked){status("Confirm that you want to publish this recommendation to your public feed.");return}
 const {data:privacy,error:privacyError}=await sb.from("podcast_member_profiles").select("is_public,activity_public").eq("user_id",user.id).maybeSingle();
 if(privacyError){status("Could not verify your community privacy settings: "+privacyError.message);return}
 if(!privacy?.is_public||!privacy?.activity_public){status("Make your member profile public and enable activity sharing before publishing to the community feed.");return}
 const {error}=await sb.from("podcast_community_activity").insert({user_id:user.id,activity_type:"listening_recommendation",episode_id:id,message:$("#cr-community-message").value.trim().slice(0,400),is_public:true});
 if(error){status("Could not publish recommendation: "+error.message);return}
 $("#cr-community-share-form").hidden=true;$("#cr-community-message").value="";await load();status("Your recommendation is now public in the community feed.");
}
async function readAll(){
 if(!user||!notifications.length)return;
 const {error}=await sb.from("community_notifications").update({read_at:new Date().toISOString()}).eq("user_id",user.id).is("read_at",null);
 if(error){status("Could not update notifications: "+error.message);return}
 await load();
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-follow]");if(b)toggleFollow(b.dataset.follow)});
$("#cr-community-search").addEventListener("input",e=>{search=e.target.value.trim().toLowerCase();render()});
$("#cr-community-sort").addEventListener("change",e=>{sort=e.target.value;render()});
$("#cr-community-share-open").addEventListener("click",()=>{$("#cr-community-share-form").hidden=false});
$("#cr-community-share-cancel").addEventListener("click",()=>{$("#cr-community-share-form").hidden=true});
$("#cr-community-share-submit").addEventListener("click",publish);
$("#cr-community-read-all").addEventListener("click",readAll);
(async()=>{await load();sb.auth.onAuthStateChange((event,session)=>{queueMicrotask(()=>load(session?.user||null,true));});})();
})();