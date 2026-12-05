import { supabase } from "./supabase-client.js";

const root=document.querySelector("[data-community]");
if(root){
 const grid=root.querySelector("[data-community-circles]");
 const status=root.querySelector("[data-community-status]");
 const search=root.querySelector("[data-community-search]");
 const category=root.querySelector("[data-community-category]");
 const signIn=root.querySelector("[data-community-signin]");
 let user=null,circles=[],memberships=new Set(),postsByCircle=new Map();
 const make=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el;};
 const announce=(message,error=false)=>{status.textContent=message;status.dataset.error=String(error);};
 const safeUrl=(value)=>{try{const url=new URL(value);return url.protocol==="https:"?url.href:null;}catch{return null;}};
 function render(){
  grid.replaceChildren();
  const term=(search?.value||"").trim().toLowerCase(),cat=category?.value||"";
  const visible=circles.filter(circle=>(!cat||circle.category===cat)&&(!term||[circle.name,circle.description,circle.category].some(value=>String(value||"").toLowerCase().includes(term))));
  if(!visible.length){grid.append(make("p","cr-muted","No public circles match those filters."));return;}
  visible.forEach(circle=>{
   const card=make("article","cr-community-card");
   const head=make("div","cr-community-card__head");
   head.append(make("span","cr-community-symbol",circle.is_featured?"✦":"◈"));
   const identity=make("div","");identity.append(make("div","cr-eyebrow",circle.category),make("h2","",circle.name));head.append(identity);card.append(head);
   card.append(make("p","cr-muted",circle.description));
   if(circle.community_rules) {
    const details=document.createElement("details");const summary=make("summary","","Community guidelines");details.append(summary,make("p","cr-muted",circle.community_rules));card.append(details);
   }
   const member=memberships.has(circle.id);
   if(!user){const link=make("a","cr-button cr-button--primary","Sign in to join");link.href="login.html?next=community.html";card.append(link);}
   else if(!member){const join=make("button","cr-button cr-button--primary","Join public circle");join.type="button";join.dataset.joinCircle=circle.id;card.append(join);}
   else card.append(make("span","cr-status-pill","Member"));
   const postSection=make("div","cr-community-posts");
   postSection.append(make("h3","","Latest conversations"));
   const rows=postsByCircle.get(circle.id)||[];
   if(!rows.length)postSection.append(make("p","cr-muted","No conversations yet. Be the first to start one."));
   rows.forEach(post=>{
    const item=make("article","cr-community-post");
    item.append(make("span","cr-status-pill",post.is_pinned?"Pinned":"Community post"));
    item.append(make("p","",post.body));
    if(post.episode_title&&safeUrl(post.episode_url)){
      const link=make("a","cr-community-episode-link",post.episode_title);link.href=safeUrl(post.episode_url);link.target="_blank";link.rel="noopener noreferrer";item.append(link);
    }
    item.append(make("small","cr-muted",new Date(post.created_at).toLocaleString()));
    postSection.append(item);
   });
   if(member){
    const form=document.createElement("form");form.className="cr-community-post-form";form.dataset.circleId=circle.id;
    const label=make("label","","Start a conversation");const textarea=document.createElement("textarea");textarea.className="cr-input";textarea.rows=3;textarea.maxLength=3000;textarea.required=true;textarea.placeholder="Share a thought with this circle…";label.append(textarea);
    const submit=make("button","cr-button cr-button--secondary","Post");submit.type="submit";form.append(label,submit);postSection.append(form);
   }
   card.append(postSection);grid.append(card);
  });
 }
 async function load(){
  if(!supabase)return announce("Community is temporarily unavailable.",true);
  announce("Loading public community circles…");
  const {data,error}=await supabase.from("podcast_community_circles")
   .select("id,name,description,category,is_public,is_featured,community_rules,branch_key")
   .eq("is_public",true).in("branch_key",["podcasting","community"])
   .order("is_featured",{ascending:false}).order("name",{ascending:true}).limit(100);
  if(error)throw error;
  circles=data||[];
  memberships=new Set();postsByCircle=new Map();
  if(circles.length){
   const ids=circles.map(circle=>circle.id);
   if(user){
    const {data:members,error:memberError}=await supabase.from("podcast_community_circle_members")
     .select("circle_id,role").eq("member_id",user.id).in("circle_id",ids);
    if(memberError)throw memberError;
    (members||[]).forEach(item=>memberships.add(item.circle_id));
   }
   const {data:posts,error:postError}=await supabase.from("podcast_community_circle_posts")
    .select("id,circle_id,body,created_at,post_type,episode_url,episode_title,is_pinned,is_locked")
    .in("circle_id",ids).is("deleted_at",null).order("is_pinned",{ascending:false})
    .order("created_at",{ascending:false}).limit(150);
   if(postError)throw postError;
   (posts||[]).forEach(post=>{
    if(!postsByCircle.has(post.circle_id))postsByCircle.set(post.circle_id,[]);
    if(postsByCircle.get(post.circle_id).length<8)postsByCircle.get(post.circle_id).push(post);
   });
  }
  const categories=[...new Set(circles.map(item=>item.category).filter(Boolean))].sort();
  if(category){const selected=category.value;category.replaceChildren(new Option("All categories",""));categories.forEach(value=>category.add(new Option(value,value)));category.value=categories.includes(selected)?selected:"";}
  render();announce("Showing "+circles.length+" public podcasting community circles.");
 }
 grid.addEventListener("click",async event=>{
  const button=event.target.closest("[data-join-circle]");
  if(!button||!user)return;
  button.disabled=true;announce("Joining circle…");
  try{
   const {error}=await supabase.from("podcast_community_circle_members").insert({
    circle_id:button.dataset.joinCircle,member_id:user.id,role:"member",joined_at:new Date().toISOString()
   });
   if(error)throw error;
   await load();announce("You joined the community circle.");
  }catch(error){announce(error?.message||"You could not join this circle.",true);button.disabled=false;}
 });
 grid.addEventListener("submit",async event=>{
  const form=event.target;
  if(!form.matches(".cr-community-post-form"))return;
  event.preventDefault();
  const textarea=form.querySelector("textarea"),body=textarea.value.trim();
  if(!body)return;
  const submit=form.querySelector("button");submit.disabled=true;
  try{
   const now=new Date().toISOString();
   const {error}=await supabase.from("podcast_community_circle_posts").insert({
    circle_id:form.dataset.circleId,author_id:user.id,body:body.slice(0,3000),
    created_at:now,updated_at:now,post_type:"discussion",is_pinned:false,is_locked:false
   });
   if(error)throw error;
   await load();announce("Your conversation was posted.");
  }catch(error){announce(error?.message||"Your post could not be published.",true);submit.disabled=false;}
 });
 search?.addEventListener("input",render);category?.addEventListener("change",render);
 (async()=>{
  if(supabase){const {data}=await supabase.auth.getUser();user=data?.user||null;}
  if(signIn)signIn.hidden=Boolean(user);
  try{await load();}catch(error){console.error("Community load failed:",error);announce("Community data could not be loaded.",true);grid.replaceChildren(make("p","cr-muted","Please try again later."));}
 })();
}
