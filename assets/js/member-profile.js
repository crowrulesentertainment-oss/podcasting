import { sb } from "./client.js";
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const id=new URLSearchParams(location.search).get("id");
(async()=>{
 const card=$("#cr-member-card");
 if(!id){card.innerHTML='<div class="cr-library-empty">This member profile link is incomplete.</div>';return}
 const {data:profile,error}=await sb.from("podcast_member_listening_profiles").select("user_id,display_name,bio,avatar_url,is_public,show_followed_shows,show_public_playlists").eq("user_id",id).maybeSingle();
 const {data:auth}=await sb.auth.getUser(),isOwner=auth?.user?.id===id;
 if(error||!profile||(!profile.is_public&&!isOwner)){card.innerHTML='<div class="cr-library-empty">This member has not made their listening profile public.</div>';return}
 document.title=(profile.display_name||"Member")+" | CrowRules Podcasting";
 card.innerHTML='<div class="cr-member-avatar">'+(profile.avatar_url?'<img src="'+esc(profile.avatar_url)+'" alt="">':'<span>CR</span>')+'</div><div><span class="cr-library-eyebrow">CROW RULES MEMBER</span><h1>'+esc(profile.display_name||"CrowRules Member")+'</h1><p>'+esc(profile.bio||"A member of the CrowRules Podcasting community.")+'</p><a class="cr-library-secondary" href="./library.html">Explore CrowRules Podcasting</a></div>';
 if(profile.show_followed_shows){
  const {data:follows}=await sb.from("podcast_member_favorites").select("podcasts(id,title,category,artwork_url,description)").eq("user_id",id);
  const list=(follows||[]).map(x=>x.podcasts).filter(Boolean);
  if(list.length){$("#cr-member-follows").hidden=false;$("#cr-member-follow-list").innerHTML=list.map(x=>'<article class="cr-media-card"><div class="cr-media-art"><img src="'+esc(x.artwork_url||"https://cevylpnoexugwgygvtgu.supabase.co/storage/v1/object/public/images/podcastinglogo.png")+'" alt=""></div><div class="cr-media-body"><h3>'+esc(x.title)+'</h3><p>'+esc(x.category||"Podcast")+'</p></div></article>').join("")}
 }
 if(profile.show_public_playlists){
  const {data:pls}=await sb.from("podcast_playlists").select("id,name,description,podcast_playlist_items(id)").eq("user_id",id).eq("is_public",true).order("updated_at",{ascending:false});
  const list=pls||[];
  if(list.length){$("#cr-member-playlists").hidden=false;$("#cr-member-playlist-list").innerHTML=list.map(p=>'<article class="cr-playlist-card"><h3>'+esc(p.name)+'</h3><p>'+esc(p.description||"")+'</p><p>'+((p.podcast_playlist_items||[]).length)+' episodes</p><a class="cr-library-secondary" href="./shared-playlist.html?id='+encodeURIComponent(p.id)+'">Open playlist</a></article>').join("")}
 }
})();
