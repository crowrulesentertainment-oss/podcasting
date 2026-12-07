import { supabase } from "./supabase-client.js";
const root=document.querySelector("[data-public-profile]");
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text??"");return el;};
const params=new URLSearchParams(location.search),handle=String(params.get("handle")||"").replace(/^@/,"").trim();
function avatar(url,name){const box=make("span","cr-member-avatar");let safe="";try{const parsed=new URL(url);if(parsed.protocol==="https:")safe=parsed.href;}catch{}if(safe){const img=make("img");img.src=safe;img.alt="";box.append(img);}else box.textContent=String(name||"CR").trim().slice(0,2).toUpperCase();return box;}
async function init(){
 if(!handle){root.replaceChildren(make("p","cr-listener-empty","No listener handle was provided."));return;}
 const result=await supabase.from("cr_podcast_profiles_v5").select("user_id,handle,display_name,bio,avatar_url,is_public,created_at").eq("handle",handle).eq("is_public",true).maybeSingle();
 if(result.error||!result.data){root.replaceChildren(make("p","cr-listener-empty","This profile is private or could not be found."));return;}
 const profile=result.data,session=await supabase.auth.getSession(),user=session.data.session?.user||null;
 const [earned,followers,following]=await Promise.all([
  supabase.from("cr_podcast_user_achievements_v5").select("achievement_id,earned_at,cr_podcast_achievements_v5(id,name,description,icon,points)").eq("user_id",profile.user_id).order("earned_at",{ascending:false}),
  user?supabase.from("cr_podcast_user_follows_v5").select("follower_id",{count:"exact",head:true}).eq("followed_id",profile.user_id):Promise.resolve({count:null}),
  user?supabase.from("cr_podcast_user_follows_v5").select("followed_id",{count:"exact",head:true}).eq("follower_id",profile.user_id):Promise.resolve({count:null})
 ]);
 const head=make("div","cr-public-profile__head");head.append(avatar(profile.avatar_url,profile.display_name||profile.handle));const identity=make("div");identity.append(make("p","cr-eyebrow","CrowRules community member"));const title=make("h1");title.append(document.createTextNode(profile.display_name||profile.handle+" "),make("em","", " / MEMBER"));identity.append(title,make("p","cr-member-handle","@"+profile.handle));head.append(identity);root.replaceChildren(head);
 if(profile.bio)root.append(make("p","cr-public-profile__bio",profile.bio));
 const stats=make("div","cr-public-profile__stats");if(user){stats.append(make("span","",(followers.count??0)+" followers"),make("span","",(following.count??0)+" following"));}else{stats.append(make("span","","Sign in to see network connections"));}root.append(stats);
 if(user&&user.id!==profile.user_id){const relation=await supabase.from("cr_podcast_user_follows_v5").select("followed_id").eq("follower_id",user.id).eq("followed_id",profile.user_id).maybeSingle();let isFollowing=Boolean(relation.data);const button=make("button","cr-button cr-button--primary",isFollowing?"Following":"Follow member");button.type="button";button.addEventListener("click",async()=>{button.disabled=true;try{if(isFollowing){const r=await supabase.from("cr_podcast_user_follows_v5").delete().eq("follower_id",user.id).eq("followed_id",profile.user_id);if(r.error)throw r.error;isFollowing=false;button.textContent="Follow member";}else{const r=await supabase.from("cr_podcast_user_follows_v5").upsert({follower_id:user.id,followed_id:profile.user_id},{onConflict:"follower_id,followed_id"});if(r.error)throw r.error;isFollowing=true;button.textContent="Following";}}catch(e){button.title=e.message||"Could not update follow.";}finally{button.disabled=false;}});root.append(button);}
 root.append(make("h2","","COMMUNITY ACHIEVEMENTS"));const grid=make("div","cr-achievement-grid");
 for(const row of earned.data||[]){const a=row.cr_podcast_achievements_v5;if(!a)continue;const card=make("article","cr-achievement");card.append(make("span","","🏅 "+(a.icon||"Achievement")),make("strong","",a.name),make("p","",a.description||"A CrowRules community achievement."),make("p","","Earned "+new Date(row.earned_at).toLocaleDateString()));grid.append(card);}
 if(!grid.children.length)grid.append(make("p","cr-listener-empty","No achievements have been awarded to this member yet."));
 root.append(grid);
}
init().catch(()=>root.replaceChildren(make("p","cr-listener-empty","Could not load this profile.")));
