(() => {
 const db=window.crSupabase,root=document.querySelector("#yearbookRoot");
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const params=new URLSearchParams(location.search),token=params.get("id");
 const safeEmbed=value=>{
  try{
   const u=new URL(value);if(u.protocol!=="https:")return "";
   if((u.hostname==="youtube.com"||u.hostname==="www.youtube.com")&&u.pathname==="/watch"){const id=u.searchParams.get("v");return id&&/^[A-Za-z0-9_-]{6,}$/.test(id)?"https://www.youtube-nocookie.com/embed/"+id:""}
   if(u.hostname==="youtu.be"){const id=u.pathname.slice(1);return /^[A-Za-z0-9_-]{6,}$/.test(id)?"https://www.youtube-nocookie.com/embed/"+id:""}
   if(u.hostname==="vimeo.com"&&/^\/[0-9]+$/.test(u.pathname))return "https://player.vimeo.com/video/"+u.pathname.slice(1);
   if(u.hostname==="open.spotify.com"&&/^\/(episode|track)\/[A-Za-z0-9]+$/.test(u.pathname))return "https://open.spotify.com/embed"+u.pathname;
   if(u.hostname==="soundcloud.com"&&/^\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(u.pathname))return "https://w.soundcloud.com/player/?url="+encodeURIComponent(u.href);
  }catch{}
  return "";
 };
 let running=false;\n async function enhance(){
  if(!db||!token||!root.querySelector(".book-pages"))return false;
  const pages=root.querySelectorAll(".book-memory");
  if(!pages.length)return false;
  const {data:book}=await db.from("podcast_community_circle_yearbooks").select("id").eq("share_token",token).maybeSingle();
  if(!book)return true;
  const user=(await db.auth.getUser()).data?.user||null;
  const items=await db.from("podcast_community_circle_yearbook_items").select("id,sort_order,memory:podcast_community_circle_memories(author_id,media_url)").eq("yearbook_id",book.id).order("sort_order");
  const rows=items.data||[];
  const ids=[...new Set(rows.map(x=>x.memory?.author_id).filter(Boolean))];
  const profiles=ids.length?await db.from("community_profiles").select("id,display_name").in("id",ids):{data:[]};
  const names=new Map((profiles.data||[]).map(x=>[x.id,x.display_name||"Community member"]));
  rows.forEach((row,i)=>{
   const page=pages[i],mem=row.memory;if(!page||!mem)return;
   if(mem.media_url&&!page.querySelector("iframe.book-embed")){
    const src=safeEmbed(mem.media_url);
    if(src){const frame=document.createElement("iframe");frame.className="book-embed";frame.src=src;frame.title="Audio or video memory";frame.loading="lazy";frame.allow="autoplay; encrypted-media; picture-in-picture";frame.allowFullscreen=true;page.append(frame)}
   }
   if(mem.author_id&&!page.querySelector(".book-credit")){
    const credit=document.createElement("small");credit.className="book-credit";credit.textContent="Shared by "+(names.get(mem.author_id)||"Community member");page.append(credit);
   }
  });
  const toolbar=root.querySelector(".book-toolbar");
  if(toolbar&&!root.querySelector(".book-page-nav")){
   const nav=document.createElement("div");nav.className="book-page-nav";
   nav.innerHTML='<button type="button" id="bookPrev" disabled>← Previous</button><span id="bookPageCount">Page 1 of '+pages.length+'</span><button type="button" id="bookNext" '+(pages.length<2?"disabled":"")+'>Next →</button>';
   toolbar.after(nav);
   let current=0;
   const show=()=>{pages.forEach((p,i)=>p.hidden=i!==current);nav.querySelector("#bookPrev").disabled=current===0;nav.querySelector("#bookNext").disabled=current===pages.length-1;nav.querySelector("#bookPageCount").textContent="Page "+(current+1)+" of "+pages.length;};
   nav.querySelector("#bookPrev").addEventListener("click",()=>{current=Math.max(0,current-1);show()});
   nav.querySelector("#bookNext").addEventListener("click",()=>{current=Math.min(pages.length-1,current+1);show()});
   show();
  }
  if(!root.querySelector(".book-reactions")){
   const result=await db.from("podcast_community_circle_yearbook_reactions").select("reaction,user_id").eq("yearbook_id",book.id);
   const reactions=result.data||[],counts={love:0,inspiring:0,nostalgia:0};reactions.forEach(r=>counts[r.reaction]=(counts[r.reaction]||0)+1);
   let mine=reactions.find(r=>r.user_id===user?.id)?.reaction||"";
   const box=document.createElement("section");box.className="book-card book-reactions";
   box.innerHTML='<h2>Leave a little love</h2><p>Celebrate the memories preserved in this yearbook.</p><div class="reaction-row">'+["love","inspiring","nostalgia"].map((key)=>'<button type="button" data-reaction="'+key+'" '+(!user?"disabled":"")+' class="'+(mine===key?"selected":"")+'">'+({love:"❤️ Love",inspiring:"✨ Inspiring",nostalgia:"📸 Nostalgia"}[key])+' <span>'+counts[key]+'</span></button>').join("")+'</div>'+(user?"":'<small>Sign in to react to this yearbook.</small>');
   root.querySelector(".book-pages")?.after(box);
   box.querySelectorAll("[data-reaction]").forEach(btn=>btn.addEventListener("click",async()=>{
    const value=btn.dataset.reaction;btn.disabled=true;
    let change;
    if(mine===value)change=await db.from("podcast_community_circle_yearbook_reactions").delete().eq("yearbook_id",book.id).eq("user_id",user.id);
    else if(mine){change=await db.from("podcast_community_circle_yearbook_reactions").delete().eq("yearbook_id",book.id).eq("user_id",user.id);if(!change.error)change=await db.from("podcast_community_circle_yearbook_reactions").insert({yearbook_id:book.id,user_id:user.id,reaction:value})}
    else change=await db.from("podcast_community_circle_yearbook_reactions").insert({yearbook_id:book.id,user_id:user.id,reaction:value});
    if(change?.error){btn.disabled=false;return}
    const refreshed=await db.from("podcast_community_circle_yearbook_reactions").select("reaction,user_id").eq("yearbook_id",book.id);
    const all=refreshed.data||[],n={love:0,inspiring:0,nostalgia:0};all.forEach(x=>n[x.reaction]++);
    const selected=all.find(x=>x.user_id===user.id)?.reaction||"";mine=selected;
    box.querySelectorAll("[data-reaction]").forEach(b=>{b.disabled=false;b.classList.toggle("selected",b.dataset.reaction===selected);b.querySelector("span").textContent=n[b.dataset.reaction]});
   }));
  }
  return true;
 }
 document.addEventListener("DOMContentLoaded",()=>{
  let attempts=0;const timer=setInterval(async()=>{attempts++;if(running)return;running=true;const done=await enhance();running=false;if(done||attempts>80)clearInterval(timer)},250);
 });
})();