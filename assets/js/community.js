import { supabase } from "./supabase-client.js";
const root=document.querySelector("[data-member-grid]"),search=document.querySelector("#community-search"),count=document.querySelector("[data-community-count]");
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text??"");return el;};
let profiles=[],user=null,following=new Set();
function avatar(url,name){const box=make("span","cr-member-avatar");let safe="";try{const parsed=new URL(url);if(parsed.protocol==="https:")safe=parsed.href;}catch{}if(safe){const img=make("img");img.src=safe;img.alt="";img.loading="lazy";box.append(img);}else box.textContent=String(name||"CR").trim().slice(0,2).toUpperCase();return box;}
function render(){
 const term=String(search?.value||"").trim().toLowerCase();
 const rows=profiles.filter(p=>[p.display_name,p.handle,p.bio].some(v=>String(v||"").toLowerCase().includes(term)));
 root.replaceChildren();count.textContent=rows.length+" public members";
 for(const p of rows){const card=make("article","cr-member-card");const top=make("div","cr-member-card__top");top.append(avatar(p.avatar_url,p.display_name||p.handle));const identity=make("div");const h=make("h2");const a=make("a","",p.display_name||p.handle||"CrowRules member");a.href="listener-profile.html?handle="+encodeURIComponent(p.handle);h.append(a);identity.append(h,make("p","cr-member-handle","@"+p.handle));top.append(identity);card.append(top);if(p.bio)card.append(make("p","",p.bio));const actions=make("div","cr-member-actions");const view=make("a","cr-button cr-button--secondary","View profile");view.href=a.href;actions.append(view);
 if(user&&user.id!==p.user_id){const button=make("button","cr-button cr-button--primary",following.has(p.user_id)?"Following":"Follow");button.type="button";button.addEventListener("click",async()=>{button.disabled=true;try{if(following.has(p.user_id)){const r=await supabase.from("cr_podcast_user_follows_v5").delete().eq("follower_id",user.id).eq("followed_id",p.user_id);if(r.error)throw r.error;following.delete(p.user_id);button.textContent="Follow";}else{const r=await supabase.from("cr_podcast_user_follows_v5").upsert({follower_id:user.id,followed_id:p.user_id},{onConflict:"follower_id,followed_id"});if(r.error)throw r.error;following.add(p.user_id);button.textContent="Following";}}catch(e){button.title=e.message||"Could not update follow."; }finally{button.disabled=false;}});actions.append(button);}
 card.append(actions);root.append(card);}
 if(!rows.length)root.append(make("p","cr-listener-empty","No public members match that search yet."));
}
async function init(){
 const session=await supabase.auth.getSession();user=session.data.session?.user||null;
 const result=await supabase.from("cr_podcast_profiles_v5").select("user_id,handle,display_name,bio,avatar_url,is_public").eq("is_public",true).not("handle","is",null).order("display_name",{ascending:true}).limit(120);
 if(result.error){root.replaceChildren(make("p","cr-listener-empty","The community directory is temporarily unavailable."));count.textContent="";return;}
 profiles=result.data||[];
 if(user){const f=await supabase.from("cr_podcast_user_follows_v5").select("followed_id").eq("follower_id",user.id);if(!f.error)following=new Set((f.data||[]).map(x=>x.followed_id));}
 render();
}
search?.addEventListener("input",render);
init().catch(()=>{root.replaceChildren(make("p","cr-listener-empty","Could not load the community directory."));});
